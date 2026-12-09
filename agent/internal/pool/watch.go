package pool

import (
	"context"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/health"
	"github.com/Huruf-Tech/huruf-deploy/agent/internal/protocol"
)

// A partition that can't start containers is restarted by its machine
// (PLAN §36.4, owner 2026-12-09): its check failed twice in a row, 10
// minutes apart, and it wasn't restarted in the last hour. Never a rental:
// a restart is downtime its renter pays for. Runs on the machine, so it
// heals while the control plane is down too.

const (
	watchEvery    = 10 * time.Minute
	restartEvery  = time.Hour
	probeLimit    = time.Minute
	failuresToAct = 2
)

// probe starts a container in the partition; exit 3 means it couldn't try
// (no probe image yet: the partition's agent pulls it at its host setup).
var probe = `docker image inspect ` + health.ProbeImage + ` >/dev/null 2>&1 || exit 3
docker run --rm --pull=never --network none --entrypoint true ` + health.ProbeImage

type watchState struct {
	mu        sync.Mutex
	failures  map[string]int
	restarted map[string]time.Time
}

// WatchPartitions checks every partition every 10 minutes while the machine
// is set up for them.
func (m *Manager) WatchPartitions(ctx context.Context, log *slog.Logger) {
	ticker := time.NewTicker(watchEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		if m.Ready() {
			m.checkPartitions(ctx, time.Now(), log)
		}
	}
}

// checkPartitions is one round: each running partition that isn't a rental
// is probed, and restarted when due. It returns the ones restarted.
func (m *Manager) checkPartitions(ctx context.Context, now time.Time, log *slog.Logger) []string {
	m.watch.mu.Lock()
	defer m.watch.mu.Unlock()
	if m.watch.failures == nil {
		m.watch.failures, m.watch.restarted = map[string]int{}, map[string]time.Time{}
	}

	// A change in progress (an update, a resize) stops partitions on purpose:
	// this round is skipped rather than counted.
	if !m.mu.TryLock() {
		return nil
	}
	s, err := m.load()
	var names []string
	if err == nil {
		for name, e := range s.Partitions {
			if !e.Isolated {
				names = append(names, name)
			}
		}
	}
	m.mu.Unlock()
	sort.Strings(names)
	usage, _ := m.Driver.Usage(ctx, names, false)

	var restarted []string
	for _, name := range names {
		if usage[name].State != "running" {
			delete(m.watch.failures, name)
			continue
		}
		check, cancel := context.WithTimeout(ctx, probeLimit)
		out, err := m.Driver.Exec(check, name, probe)
		cancel()
		switch {
		case err == nil:
			delete(m.watch.failures, name)
			continue
		case strings.Contains(err.Error(), "exit status 3"):
			continue // couldn't try: no verdict
		}
		m.watch.failures[name]++
		if log != nil {
			log.Warn("partition can't start containers", "partition", name,
				"failures", m.watch.failures[name], "error", err, "output", out)
		}
		if m.watch.failures[name] < failuresToAct || now.Sub(m.watch.restarted[name]) < restartEvery {
			continue
		}
		if _, err := m.Restart(ctx, protocol.PartitionNamePayload{Name: name}); err != nil {
			if log != nil {
				log.Error("restarting a partition that can't start containers", "partition", name, "error", err)
			}
			continue
		}
		m.watch.restarted[name] = now
		delete(m.watch.failures, name)
		restarted = append(restarted, name)
		if log != nil {
			log.Info("restarted a partition that couldn't start containers", "partition", name)
		}
	}
	return restarted
}
