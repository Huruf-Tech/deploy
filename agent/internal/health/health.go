// Package health answers one question (PLAN §36.2): can this server start a
// container right now? Running containers say nothing about it: on
// 2026-12-06 and 2026-12-09 a partition kept serving while every new
// container failed ("function not implemented" mounting its layers).
package health

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/protocol"
	"github.com/Huruf-Tech/huruf-deploy/agent/internal/sh"
)

// ProbeImage is tiny and pulled at host setup; checks never pull it, so a
// check is about this server, not Docker Hub.
const ProbeImage = "busybox:1.37"

const (
	every   = 10 * time.Minute
	timeout = 30 * time.Second
)

// Docker's words when the server, not the app, can't start containers.
var signs = []string{
	"function not implemented",
	"unsafe procfs",
	"failed to create shim",
	"oci runtime create failed",
}

// Broken says whether Docker's error text looks like the server can't start
// containers. It only prompts a check: an app's own mistake can read alike.
func Broken(text string) bool {
	text = strings.ToLower(text)
	for _, s := range signs {
		if strings.Contains(text, s) {
			return true
		}
	}
	return false
}

// errNoProbe means the check couldn't run: no probe image and no pull.
var errNoProbe = errors.New("the probe image is missing and couldn't be pulled")

// Checker runs the check, one at a time, and keeps its latest result until
// a poll has carried it.
type Checker struct {
	Log *slog.Logger
	// Probe tries to start a container; tests replace it.
	Probe func(ctx context.Context) error

	mu      sync.Mutex // one check at a time
	stateMu sync.Mutex
	last    *protocol.PollRequestHealthContainers
	unsent  int // a generation: bumped when `last` changes, cleared once delivered
	kick    chan struct{}
}

// Default is the agent's checker; Docker and the builder report to it.
var Default = &Checker{}

func (c *Checker) wake() chan struct{} {
	c.stateMu.Lock()
	defer c.stateMu.Unlock()
	if c.kick == nil {
		c.kick = make(chan struct{}, 1)
	}
	return c.kick
}

// Observe asks for a check now when a Docker error looks like this server's.
func (c *Checker) Observe(err error) {
	if err == nil || !Broken(err.Error()) {
		return
	}
	select {
	case c.wake() <- struct{}{}:
	default: // one is already due
	}
}

// Check tries to start a container and records the outcome. It returns
// Docker's error when it can't; nil also when the check couldn't run.
func (c *Checker) Check(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	probe := c.Probe
	if probe == nil {
		probe = run
	}
	err := probe(ctx)
	if errors.Is(err, errNoProbe) || ctx.Err() != nil {
		if c.Log != nil && err != nil {
			c.Log.Warn("container check skipped", "error", err)
		}
		return nil
	}
	c.record(err)
	return err
}

func (c *Checker) record(err error) {
	c.stateMu.Lock()
	defer c.stateMu.Unlock()
	ok := err == nil
	if c.last != nil && c.last.Ok == ok {
		return // only changes are reported
	}
	status := &protocol.PollRequestHealthContainers{Ok: ok, At: time.Now().UTC().Format(time.RFC3339)}
	if !ok {
		status.Error = sh.Cap(err.Error(), 500)
	}
	c.last = status
	c.unsent++
	if c.Log != nil {
		c.Log.Info("container check changed", "ok", ok, "error", status.Error)
	}
}

// Pending is the result a poll should carry (nil when already delivered),
// with the generation to pass to Delivered.
func (c *Checker) Pending() (*protocol.PollRequestHealth, int) {
	c.stateMu.Lock()
	defer c.stateMu.Unlock()
	if c.unsent == 0 || c.last == nil {
		return nil, 0
	}
	status := *c.last
	return &protocol.PollRequestHealth{Containers: &status}, c.unsent
}

// Delivered clears what a poll carried, unless the result changed since.
func (c *Checker) Delivered(generation int) {
	c.stateMu.Lock()
	defer c.stateMu.Unlock()
	if generation != 0 && generation == c.unsent {
		c.unsent = 0
	}
}

// Run checks every 10 minutes, and at once when Observe saw a sign.
func (c *Checker) Run(ctx context.Context) {
	timer := time.NewTimer(time.Minute) // let Docker settle after a start
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		case <-c.wake():
		}
		_ = c.Check(ctx)
		timer.Reset(every)
	}
}

// run starts the probe container: no network, no pull, gone when done.
func run(ctx context.Context) error {
	if _, err := sh.Run(ctx, "docker", "image", "inspect", ProbeImage); err != nil {
		pull, cancel := context.WithTimeout(ctx, time.Minute)
		defer cancel()
		if _, err := sh.Run(pull, "docker", "pull", "-q", ProbeImage); err != nil {
			return errors.Join(errNoProbe, err)
		}
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	_, err := sh.Run(ctx, "docker", "run", "--rm", "--pull=never", "--network", "none",
		"--entrypoint", "true", ProbeImage)
	if ctx.Err() != nil {
		return errors.New("starting a container took longer than 30 seconds")
	}
	return err
}

// Pull fetches the probe image at host setup; a note when it can't.
func Pull(ctx context.Context) string {
	if _, err := sh.Run(ctx, "docker", "image", "inspect", ProbeImage); err == nil {
		return ""
	}
	if _, err := sh.Run(ctx, "docker", "pull", "-q", ProbeImage); err != nil {
		return "The container check's image (" + ProbeImage + ") couldn't be pulled; it's tried again at the next check"
	}
	return ""
}
