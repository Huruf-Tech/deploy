package pool

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/protocol"
)

// checking fails the container check while `broken` is installed.
type checking struct {
	*fake
	installed *string
	broken    string
}

func (c *checking) Exec(ctx context.Context, name, script string) (string, error) {
	if script == canStart && *c.installed == c.broken {
		return "", errors.New("function not implemented")
	}
	return c.fake.Exec(ctx, name, script)
}

// fakeSysbox replaces what an update does to the machine, and records it.
func fakeSysbox(t *testing.T, version string, missing ...string) (*string, *[]string) {
	t.Helper()
	installed, installs := version, []string{}
	saved := sysboxOps
	t.Cleanup(func() { sysboxOps = saved })
	sysboxOps.installed = func(context.Context) string { return installed }
	sysboxOps.fetch = func(_ context.Context, v string) (string, error) {
		if slices.Contains(missing, v) {
			return "", errors.New("404")
		}
		return v + ".deb", nil
	}
	sysboxOps.install = func(_ context.Context, deb string) error {
		installed = strings.TrimSuffix(strings.TrimPrefix(deb, "v"), ".deb")
		installs = append(installs, installed)
		return nil
	}
	sysboxOps.settle = time.Second
	return &installed, &installs
}

func updateSetup(t *testing.T, broken string) (*Manager, *fake, *[]string) {
	t.Helper()
	m, f := setup(t)
	installed, installs := fakeSysbox(t, "0.7.1")
	m.Driver = &checking{fake: f, installed: installed, broken: broken}
	size := protocol.PartitionSize{Cpus: 0.5, MemMb: 512, DiskGb: 10}
	create(t, m, "a", size, false)
	create(t, m, "b", size, false)
	create(t, m, "off", size, false)
	f.down["off"] = true
	f.lifecycle = nil
	return m, f, installs
}

func TestUpdateSysboxStopsInstallsAndProves(t *testing.T) {
	m, f, installs := updateSetup(t, "")
	result, err := m.UpdateSysbox(context.Background(), protocol.SysboxUpdatePayload{Version: "v0.7.2"})
	if err != nil {
		t.Fatal(err)
	}
	if result["from"] != "0.7.1" || result["to"] != "0.7.2" || !slices.Equal(*installs, []string{"0.7.2"}) {
		t.Errorf("result %v, installs %v", result, *installs)
	}
	// A stopped partition stays stopped.
	if want := []string{"stop a", "stop b", "start a", "start b"}; !slices.Equal(f.lifecycle, want) {
		t.Errorf("lifecycle %v, want %v", f.lifecycle, want)
	}
	checks := 0
	for _, s := range f.scripts {
		if s == canStart {
			checks++
		}
	}
	if checks != 2 {
		t.Errorf("each started partition is checked: %d checks", checks)
	}
}

func TestUpdateSysboxPutsTheOldOneBack(t *testing.T) {
	m, f, installs := updateSetup(t, "0.7.2")
	result, err := m.UpdateSysbox(context.Background(), protocol.SysboxUpdatePayload{Version: "v0.7.2"})
	if err == nil || !strings.Contains(err.Error(), "0.7.1 was put back") {
		t.Fatalf("error: %v", err)
	}
	if result["rolledBack"] != true || !slices.Equal(*installs, []string{"0.7.2", "0.7.1"}) {
		t.Errorf("result %v, installs %v", result, *installs)
	}
	if want := []string{"stop a", "stop b", "start a", "start b", "stop a", "stop b", "start a", "start b"}; !slices.Equal(f.lifecycle, want) {
		t.Errorf("lifecycle %v", f.lifecycle)
	}
}

func TestUpdateSysboxRefusesWithoutAWayBack(t *testing.T) {
	m, f := setup(t)
	_, installs := fakeSysbox(t, "0.7.1", "v0.7.1")
	create(t, m, "a", protocol.PartitionSize{Cpus: 0.5, MemMb: 512, DiskGb: 10}, false)
	f.lifecycle = nil
	if _, err := m.UpdateSysbox(context.Background(), protocol.SysboxUpdatePayload{Version: "v0.7.2"}); err == nil || !strings.Contains(err.Error(), "nothing changed") {
		t.Fatalf("error: %v", err)
	}
	if len(f.lifecycle) != 0 || len(*installs) != 0 {
		t.Errorf("nothing may stop or install: %v %v", f.lifecycle, *installs)
	}
}

func TestUpdateSysboxRentalsAndSameVersion(t *testing.T) {
	m, f := setup(t)
	_, installs := fakeSysbox(t, "0.7.1")
	create(t, m, "rent", protocol.PartitionSize{Cpus: 0.5, MemMb: 512, DiskGb: 10}, true)
	f.lifecycle = nil
	ctx := context.Background()
	if _, err := m.UpdateSysbox(ctx, protocol.SysboxUpdatePayload{Version: "v0.7.2"}); err == nil || !strings.Contains(err.Error(), "renter") {
		t.Fatalf("a running rental refuses without consent: %v", err)
	}
	if result, err := m.UpdateSysbox(ctx, protocol.SysboxUpdatePayload{Version: "v0.7.1"}); err != nil || result["unchanged"] != true {
		t.Fatalf("same release: %v %v", result, err)
	}
	if _, err := m.UpdateSysbox(ctx, protocol.SysboxUpdatePayload{Version: "0.7.2; rm -rf /"}); err == nil {
		t.Fatal("a release tag only")
	}
	if len(f.lifecycle) != 0 || len(*installs) != 0 {
		t.Errorf("nothing ran: %v %v", f.lifecycle, *installs)
	}
	if _, err := m.UpdateSysbox(ctx, protocol.SysboxUpdatePayload{Version: "v0.7.2", Rentals: true}); err != nil {
		t.Fatalf("with consent: %v", err)
	}
}
