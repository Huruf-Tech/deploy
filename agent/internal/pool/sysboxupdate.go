package pool

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/health"
	"github.com/Huruf-Tech/huruf-deploy/agent/internal/protocol"
)

// Updating Sysbox (`sysbox.update`, PLAN §37.2). Sysbox can't be replaced
// under running partitions, so they stop meanwhile: 2–3 minutes for the apps
// only they run. Both packages are fetched before anything stops, so a
// failed update can always put the old release back.

var sysboxRelease = regexp.MustCompile(`^v\d+\.\d+\.\d+$`)

// What an update does to the machine; tests replace it.
var sysboxOps = struct {
	installed func(ctx context.Context) string
	fetch     func(ctx context.Context, version string) (string, error)
	install   func(ctx context.Context, deb string) error
	// How long a partition gets to start a container again.
	settle time.Duration
}{installedSysbox, fetchSysbox, installSysbox, 3 * time.Minute}

// canStart waits for the Docker inside to answer, then starts the probe
// container there (pulled if this partition never had it).
var canStart = `for i in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker image inspect ` + health.ProbeImage + ` >/dev/null 2>&1 || docker pull -q ` + health.ProbeImage + ` >/dev/null
docker run --rm --pull=never --network none --entrypoint true ` + health.ProbeImage

// UpdateSysbox installs `p.Version` and proves every partition that ran can
// start a container again; on any failure the old release goes back.
func (m *Manager) UpdateSysbox(ctx context.Context, p protocol.SysboxUpdatePayload) (map[string]any, error) {
	if !sysboxRelease.MatchString(p.Version) {
		return nil, fmt.Errorf("invalid Sysbox release %q", p.Version)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	s, err := m.ready()
	if err != nil {
		return nil, err
	}
	from := sysboxOps.installed(ctx)
	result := map[string]any{"from": from, "to": strings.TrimPrefix(p.Version, "v")}
	if from == "" {
		return result, errors.New("sysbox isn't installed here: set the machine up first")
	}
	if "v"+from == p.Version {
		result["unchanged"] = true
		return result, nil
	}

	running, err := m.running(ctx, s)
	if err != nil {
		return result, err
	}
	if !p.Rentals {
		for _, name := range running {
			if s.Partitions[name].Isolated {
				return result, fmt.Errorf("rented partition %s runs here: its renter must be told before it stops", name)
			}
		}
	}
	result["partitions"] = running

	// Both packages first: once partitions stop, the way back must be here.
	next, err := sysboxOps.fetch(ctx, p.Version)
	if err != nil {
		return result, err
	}
	previous, err := sysboxOps.fetch(ctx, "v"+from)
	if err != nil {
		return result, fmt.Errorf("can't keep Sysbox %s to go back to, so nothing changed: %w", from, err)
	}

	if err := m.stopAll(ctx, running); err != nil {
		m.startAll(ctx, running) // nothing installed yet: as before
		return result, fmt.Errorf("stopping partitions, so nothing changed: %w", err)
	}
	failed := sysboxOps.install(ctx, next)
	if failed == nil {
		failed = m.startAll(ctx, running)
	}
	if failed == nil {
		return result, nil
	}

	// Back to the release that worked.
	_ = m.stopAll(ctx, running)
	back := sysboxOps.install(ctx, previous)
	if back == nil {
		back = m.startAll(ctx, running)
	}
	result["rolledBack"] = back == nil
	if back != nil {
		return result, fmt.Errorf("sysbox %s failed (%v), and putting %s back failed too: %w", p.Version, failed, from, back)
	}
	return result, fmt.Errorf("sysbox %s failed, so %s was put back and the partitions run again: %w", p.Version, from, failed)
}

// running are the partitions Docker runs now; stopped ones stay stopped.
func (m *Manager) running(ctx context.Context, s *state) ([]string, error) {
	names := make([]string, 0, len(s.Partitions))
	for name := range s.Partitions {
		names = append(names, name)
	}
	usage, err := m.Driver.Usage(ctx, names, false)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, name := range names {
		if usage[name].State == "running" {
			out = append(out, name)
		}
	}
	sort.Strings(out)
	return out, nil
}

func (m *Manager) stopAll(ctx context.Context, names []string) error {
	var errs []error
	for _, name := range names {
		if err := m.Driver.Stop(ctx, name); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", name, err))
		}
	}
	return errors.Join(errs...)
}

// startAll starts them, forwards their ports again, and waits until each
// starts a container. Every one is tried, whatever the others do.
func (m *Manager) startAll(ctx context.Context, names []string) error {
	var errs []error
	for _, name := range names {
		if err := m.Driver.Start(ctx, name); err != nil {
			errs = append(errs, fmt.Errorf("starting %s: %w", name, err))
		}
	}
	if len(names) > 0 && m.state != nil {
		if err := m.forward(ctx, m.state.Forwards, nil); err != nil {
			errs = append(errs, fmt.Errorf("forwarding ports: %w", err))
		}
	}
	for _, name := range names {
		check, cancel := context.WithTimeout(ctx, sysboxOps.settle)
		_, err := m.Driver.Exec(check, name, canStart)
		cancel()
		if err != nil {
			errs = append(errs, fmt.Errorf("%s can't start containers: %w", name, err))
		}
	}
	return errors.Join(errs...)
}
