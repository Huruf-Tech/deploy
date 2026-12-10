package main

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"io"
	"log/slog"
	"net"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

const goodCode = "cabcdefghijklmnopqrstuvwxyz"

// fakeAPI plays the control plane.
type fakeAPI struct {
	mu     sync.Mutex
	opened []OpenRequest
	close  []string
	ended  []Traffic
	beats  int
	last   []Traffic
}

func (f *fakeAPI) Open(_ context.Context, r OpenRequest) (OpenResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Code != "" && r.Code != goodCode {
		return OpenResult{}, Refused{"This code was used or expired"}
	}
	f.opened = append(f.opened, r)
	return OpenResult{ID: "t" + strconv.Itoa(len(f.opened)), URL: "https://calm-river.tunnel.test", LocalPort: 3700}, nil
}

func (f *fakeAPI) Heartbeat(_ context.Context, list []Traffic, _ string) ([]string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.beats++
	f.last = list
	out := f.close
	f.close = nil
	return out, nil
}

func (f *fakeAPI) Ended(_ context.Context, t Traffic) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.ended = append(f.ended, t)
	return nil
}

func start(t *testing.T) (*fakeAPI, string) {
	t.Helper()
	_, key, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(key)
	api := &fakeAPI{}
	g := &Gateway{API: api, Signer: signer, Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
		PortMin: 45000, PortMax: 45999, ReportEvery: 50 * time.Millisecond}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go func() { _ = g.Serve(ctx, l) }()
	return api, l.Addr().String()
}

func dial(t *testing.T, addr, user string) (*ssh.Client, error) {
	t.Helper()
	return ssh.Dial("tcp", addr, &ssh.ClientConfig{
		User:            user,
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         5 * time.Second,
	})
}

func TestACodeOpensATunnelThatCarriesVisitors(t *testing.T) {
	api, addr := start(t)
	client, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()

	// What `ssh -R 80:localhost:3000` asks for.
	forward, err := client.Listen("tcp", "0.0.0.0:80")
	if err != nil {
		t.Fatalf("forward refused: %v", err)
	}
	api.mu.Lock()
	port := api.opened[0].Port
	code := api.opened[0].Code
	api.mu.Unlock()
	if code != goodCode || port < 45000 {
		t.Fatalf("open asked %+v", api.opened[0])
	}

	// The member's local app: echoes with a prefix.
	go func() {
		c, err := forward.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		line, _ := bufio.NewReader(c).ReadString('\n')
		_, _ = io.WriteString(c, "app:"+line)
	}()

	// A visitor, as Traefik would connect to the gateway's port.
	visitor, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(port), 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer visitor.Close()
	_, _ = io.WriteString(visitor, "GET /\n")
	_ = visitor.SetReadDeadline(time.Now().Add(5 * time.Second))
	got, _ := bufio.NewReader(visitor).ReadString('\n')
	if got != "app:GET /\n" {
		t.Fatalf("visitor got %q", got)
	}

	// Traffic is reported while the visitor's connection is still open (the
	// proxy keeps it for reuse), not only once it closes.
	deadline := time.Now().Add(2 * time.Second)
	for {
		api.mu.Lock()
		last := api.last
		api.mu.Unlock()
		if len(last) == 1 && last[0].BytesIn == 6 && last[0].BytesOut == 10 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("heartbeat traffic %+v, want 6 in and 10 out", last)
		}
		time.Sleep(20 * time.Millisecond)
	}

	// A second forward on the same connection: one tunnel each.
	if _, err := client.Listen("tcp", "0.0.0.0:81"); err == nil {
		t.Error("a second forward was accepted")
	}
}

func TestTheURLIsPrintedAndCtrlCCloses(t *testing.T) {
	api, addr := start(t)
	client, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	s, err := client.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	stdout, _ := s.StdoutPipe()
	stdin, _ := s.StdinPipe()
	if err := s.Shell(); err != nil {
		t.Fatalf("a shell request (to print to) is accepted: %v", err)
	}
	if _, err := client.Listen("tcp", "0.0.0.0:80"); err != nil {
		t.Fatal(err)
	}
	r := bufio.NewReader(stdout)
	var printed string
	for i := 0; i < 5 && !strings.Contains(printed, "https://"); i++ {
		line, err := r.ReadString('\n')
		if err != nil {
			break
		}
		printed += line
	}
	if !strings.Contains(printed, "https://calm-river.tunnel.test") {
		t.Fatalf("printed %q", printed)
	}
	_, _ = stdin.Write([]byte{3})
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		api.mu.Lock()
		n := len(api.ended)
		api.mu.Unlock()
		if n == 1 {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("Ctrl+C didn't end the tunnel")
}

func TestOnlyTunnels(t *testing.T) {
	_, addr := start(t)
	if _, err := dial(t, addr, "root"); err == nil {
		t.Fatal("a user that isn't a code got in without a key")
	}
	client, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	// -L into our network.
	if _, err := client.Dial("tcp", "127.0.0.1:22"); err == nil {
		t.Error("a local forward was opened")
	}
	// A command.
	s, err := client.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Run("id"); err == nil {
		t.Error("a command ran")
	}
	// A subsystem (sftp), on a connection of its own: one session each.
	other, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	s2, err := other.NewSession()
	if err != nil {
		t.Fatal(err)
	}
	if err := s2.RequestSubsystem("sftp"); err == nil {
		t.Error("sftp was allowed")
	}
}

func TestRefusalsAndClosingFromTheDashboard(t *testing.T) {
	api, addr := start(t)
	used := strings.Repeat("c", 1) + strings.Repeat("a", 26)
	client, err := dial(t, addr, used)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := client.Listen("tcp", "0.0.0.0:80"); err == nil {
		t.Error("a used code opened a tunnel")
	}
	client.Close()

	client, err = dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	if _, err := client.Listen("tcp", "0.0.0.0:80"); err != nil {
		t.Fatal(err)
	}
	api.mu.Lock()
	api.close = []string{"t1"}
	api.mu.Unlock()
	done := make(chan error, 1)
	go func() { done <- client.Wait() }()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("closing from the dashboard didn't drop the connection")
	}
}

func TestARefusedAppIsExplainedInTheTerminal(t *testing.T) {
	fake, addr := start(t)
	client, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	s, _ := client.NewSession()
	stdout, _ := s.StdoutPipe()
	_ = s.Shell()
	// The forward without a listener behind it: the member's side refuses
	// each visitor, as a laptop with nothing on that port does.
	ok, _, err := client.SendRequest("tcpip-forward", true,
		ssh.Marshal(struct {
			Addr string
			Port uint32
		}{"0.0.0.0", 80}))
	if err != nil || !ok {
		t.Fatalf("forward refused: %v", err)
	}
	r := bufio.NewReader(stdout)
	opened, _ := r.ReadString('\n')
	for !strings.Contains(opened, "https://") {
		opened, _ = r.ReadString('\n')
	}
	if !strings.Contains(opened, "this computer's port 3700") {
		t.Fatalf("the open line says the local port: %q", opened)
	}

	fake.mu.Lock()
	port := fake.opened[0].Port
	fake.mu.Unlock()
	visitor, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(port), 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	visitor.Close()
	deadline := time.Now().Add(5 * time.Second)
	var printed string
	for time.Now().Before(deadline) && !strings.Contains(printed, "127.0.0.1 instead of localhost") {
		line, err := r.ReadString('\n')
		if err != nil {
			break
		}
		printed += line
	}
	if !strings.Contains(printed, "port 3700 on this computer refused") {
		t.Fatalf("printed %q", printed)
	}
}

func TestLimitsForAPublicPort(t *testing.T) {
	_, key, _ := ed25519.GenerateKey(rand.Reader)
	signer, _ := ssh.NewSignerFromKey(key)
	g := &Gateway{API: &fakeAPI{}, Signer: signer, Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
		PortMin: 46000, PortMax: 46999, MaxPerIP: 2, OpenWithin: 300 * time.Millisecond}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { _ = g.Serve(ctx, l) }()
	addr := l.Addr().String()

	// Two from one address, then refused.
	a, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	if c, err := dial(t, addr, goodCode); err == nil {
		c.Close()
		t.Fatal("a third connection from one address was let in")
	}

	// A connection that never asks for a tunnel is closed.
	done := make(chan error, 1)
	go func() { done <- a.Wait() }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("an idle connection without a tunnel stayed open")
	}

	// Its place is free again.
	time.Sleep(100 * time.Millisecond)
	c, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatalf("a freed place wasn't given back: %v", err)
	}
	c.Close()

	// One session per connection.
	d, err := dial(t, addr, goodCode)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.NewSession(); err != nil {
		t.Fatal(err)
	}
	if _, err := d.NewSession(); err == nil {
		t.Error("a second session was accepted")
	}
}
