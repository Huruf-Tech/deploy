package pool

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/protocol"
)

// probing fails the container probe for `broken` partitions.
type probing struct {
	*fake
	broken map[string]error
}

func (p *probing) Exec(ctx context.Context, name, script string) (string, error) {
	if script == probe {
		return "", p.broken[name]
	}
	return p.fake.Exec(ctx, name, script)
}

func TestBrokenPartitionsAreRestartedTwiceFailedAtMostHourly(t *testing.T) {
	m, f := setup(t)
	size := protocol.PartitionSize{Cpus: 0.5, MemMb: 512, DiskGb: 10}
	create(t, m, "a", size, false)
	create(t, m, "rent", size, true)
	create(t, m, "fine", size, false)
	broken := errors.New("exit status 125: function not implemented")
	p := &probing{fake: f, broken: map[string]error{"a": broken, "rent": broken}}
	m.Driver = p
	f.lifecycle = nil
	ctx, now := context.Background(), time.Now()

	if got := m.checkPartitions(ctx, now, nil); len(got) != 0 {
		t.Fatalf("one failure isn't enough: %v", got)
	}
	if got := m.checkPartitions(ctx, now.Add(10*time.Minute), nil); !slices.Equal(got, []string{"a"}) {
		t.Fatalf("restarted %v, want [a] (never a rental)", got)
	}
	if want := []string{"stop a", "start a"}; !slices.Equal(f.lifecycle, want) {
		t.Errorf("lifecycle %v", f.lifecycle)
	}

	// Still broken after it: not again within the hour.
	m.checkPartitions(ctx, now.Add(20*time.Minute), nil)
	if got := m.checkPartitions(ctx, now.Add(30*time.Minute), nil); len(got) != 0 {
		t.Fatalf("restarted again within the hour: %v", got)
	}
	if got := m.checkPartitions(ctx, now.Add(80*time.Minute), nil); !slices.Equal(got, []string{"a"}) {
		t.Fatalf("after the hour: %v", got)
	}

	// A partition that couldn't try (no probe image) and a fixed one reset.
	p.broken["a"] = errors.New("exit status 3")
	m.checkPartitions(ctx, now.Add(90*time.Minute), nil)
	if m.watch.failures["a"] != 0 {
		t.Errorf("no verdict counts nothing: %d", m.watch.failures["a"])
	}
}

func TestWatchSkipsWhileAChangeRuns(t *testing.T) {
	m, f := setup(t)
	create(t, m, "a", protocol.PartitionSize{Cpus: 0.5, MemMb: 512, DiskGb: 10}, false)
	m.Driver = &probing{fake: f, broken: map[string]error{"a": errors.New("x")}}
	m.mu.Lock()
	got := m.checkPartitions(context.Background(), time.Now(), nil)
	m.mu.Unlock()
	if got != nil || m.watch.failures["a"] != 0 {
		t.Fatalf("an update in progress isn't a failure: %v %v", got, m.watch.failures)
	}
}
