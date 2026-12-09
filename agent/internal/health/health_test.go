package health

import (
	"context"
	"errors"
	"testing"
)

func TestBrokenOnDockersWords(t *testing.T) {
	for _, text := range []string{
		// Server 1, 2026-12-09.
		`docker: Error response from daemon: failed to unmount /tmp/containerd-mount1413837042: function not implemented: failed to mount /tmp/containerd-mount1413837042: mount source: "overlay"`,
		`OCI runtime exec failed: exec failed: unable to start container process: error adding pid 2323981 to cgroups: failed to write 2323981: openat2 /sys/fs/cgroup/system.slice/docker-3bf6.scope/cgroup.procs: function not implemented`,
		`OCI runtime create failed: runc create failed: unable to start container process: error during container init: unsafe procfs detected`,
		`failed to create shim task: OCI runtime create failed`,
	} {
		if !Broken(text) {
			t.Errorf("not recognized: %s", text)
		}
	}
	for _, text := range []string{"exit status 1", "npm ERR! missing script: build", "no space left on device"} {
		if Broken(text) {
			t.Errorf("recognized wrongly: %s", text)
		}
	}
}

func TestOnlyChangesAreReportedUntilDelivered(t *testing.T) {
	failing := errors.New("function not implemented")
	var next error
	c := &Checker{Probe: func(context.Context) error { return next }}

	if h, _ := c.Pending(); h != nil {
		t.Fatal("nothing checked yet, nothing to send")
	}
	_ = c.Check(context.Background())
	h, gen := c.Pending()
	if h == nil || !h.Containers.Ok {
		t.Fatalf("first result is sent: %+v", h)
	}
	c.Delivered(gen)
	_ = c.Check(context.Background())
	if h, _ := c.Pending(); h != nil {
		t.Fatal("unchanged: not sent again")
	}

	next = failing
	if err := c.Check(context.Background()); err == nil {
		t.Fatal("Check returns Docker's error")
	}
	h, gen = c.Pending()
	if h == nil || h.Containers.Ok || h.Containers.Error == "" {
		t.Fatalf("broken is sent with the error: %+v", h)
	}
	// It changes back before the poll that carried it is answered: the
	// newer result must still go out.
	next = nil
	_ = c.Check(context.Background())
	c.Delivered(gen)
	if h, _ := c.Pending(); h == nil || !h.Containers.Ok {
		t.Fatalf("the newer result is still pending: %+v", h)
	}
}

func TestNoProbeImageChangesNothing(t *testing.T) {
	c := &Checker{Probe: func(context.Context) error { return errors.Join(errNoProbe, errors.New("pull: offline")) }}
	if err := c.Check(context.Background()); err != nil {
		t.Fatalf("a check that couldn't run isn't a failure: %v", err)
	}
	if h, _ := c.Pending(); h != nil {
		t.Fatal("nothing to report")
	}
}

func TestObserveKicksOnlyOnSigns(t *testing.T) {
	c := &Checker{}
	c.Observe(errors.New("exit status 1"))
	select {
	case <-c.wake():
		t.Fatal("an app's own error doesn't prompt a check")
	default:
	}
	c.Observe(errors.New("mount: function not implemented"))
	select {
	case <-c.wake():
	default:
		t.Fatal("Docker's sign prompts a check")
	}
}
