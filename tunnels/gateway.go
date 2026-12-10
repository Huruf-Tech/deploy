package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/rand/v2"
	"net"
	"regexp"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/ssh"
)

// The SSH tunnel gateway (PLAN §38). A member connects with a one-time code
// as the SSH user (no other authentication) or a registered key, asks for
// one remote forward (`ssh -R 80:localhost:3000`), and gets a public URL.
// Nothing else is served: no shell, no command, no local forward into our
// network, no agent or X11 forwarding.

// A one-time code: `c` and 26 base32 characters. Names are at most 24.
var codeUser = regexp.MustCompile(`^c[a-z2-7]{26}$`)

type Gateway struct {
	API     API
	Signer  ssh.Signer
	Log     *slog.Logger
	PortMin int
	PortMax int
	// How often the open tunnels are reported (10 s), and clients pinged.
	ReportEvery    time.Duration
	KeepaliveEvery time.Duration
	// Limits for a public port (PLAN §38.3): open connections per address
	// and in all, and how long a connection may stay without a tunnel.
	MaxPerIP   int
	MaxConns   int
	OpenWithin time.Duration

	mu      sync.Mutex
	tunnels map[string]*tunnel
	conns   map[string]int // open connections per address
	total   int
}

// admit counts a connection in, or refuses it past the limits.
func (g *Gateway) admit(ip string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	perIP, total := g.MaxPerIP, g.MaxConns
	if perIP <= 0 {
		perIP = 10
	}
	if total <= 0 {
		total = 2000
	}
	if g.conns[ip] >= perIP || g.total >= total {
		return false
	}
	g.conns[ip]++
	g.total++
	return true
}

func (g *Gateway) release(ip string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.total--
	if g.conns[ip]--; g.conns[ip] <= 0 {
		delete(g.conns, ip)
	}
}

// tunnel is one member connection's forward: its listener on the
// ingress network, where Traefik sends visitors.
type tunnel struct {
	id       string
	conn     *ssh.ServerConn
	listener net.Listener
	bindAddr string
	bindPort uint32
	in, out  atomic.Int64
	say      func(string)
	// The app's port on the member's computer, when known; and the last
	// time they were told it can't be reached (at most every 30 s).
	localPort int
	toldAt    atomic.Int64
}

// unreachable tells the member, in their terminal, why visitors get a Bad
// Gateway: their computer refused the connection to their app.
func (t *tunnel) unreachable() {
	now := time.Now().Unix()
	last := t.toldAt.Load()
	if now-last < 30 || !t.toldAt.CompareAndSwap(last, now) {
		return
	}
	port := "your app's port"
	if t.localPort > 0 {
		port = "port " + strconv.Itoa(t.localPort)
	}
	t.say("")
	t.say("  A visitor got \"Bad Gateway\": " + port + " on this computer refused the connection.")
	t.say("  Is your app running on that port? If it is, close this (Ctrl+C) and run")
	t.say("  the command again with 127.0.0.1 instead of localhost.")
	t.say("")
}

func (g *Gateway) config() *ssh.ServerConfig {
	cfg := &ssh.ServerConfig{
		ServerVersion: "SSH-2.0-HurufTunnels",
		MaxAuthTries:  3,
		// A code is the user name; it's checked when the tunnel opens, once.
		NoClientAuth: true,
		NoClientAuthCallback: func(meta ssh.ConnMetadata) (*ssh.Permissions, error) {
			if codeUser.MatchString(meta.User()) {
				return &ssh.Permissions{Extensions: map[string]string{"code": meta.User()}}, nil
			}
			return nil, errors.New("a code or a registered key is needed")
		},
		PublicKeyCallback: func(meta ssh.ConnMetadata, key ssh.PublicKey) (*ssh.Permissions, error) {
			return &ssh.Permissions{Extensions: map[string]string{
				"key":  ssh.FingerprintSHA256(key),
				"name": meta.User(),
			}}, nil
		},
	}
	cfg.AddHostKey(g.Signer)
	return cfg
}

// Serve accepts members until ctx ends.
func (g *Gateway) Serve(ctx context.Context, l net.Listener) error {
	g.mu.Lock()
	if g.tunnels == nil {
		g.tunnels = map[string]*tunnel{}
	}
	g.conns = map[string]int{}
	g.mu.Unlock()
	cfg := g.config()
	go func() { <-ctx.Done(); l.Close() }()
	go g.report(ctx)
	for {
		c, err := l.Accept()
		if err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return err
		}
		ip, _, _ := net.SplitHostPort(c.RemoteAddr().String())
		if !g.admit(ip) {
			c.Close() // too many from this address, or in all
			continue
		}
		go func() {
			defer g.release(ip)
			g.handle(ctx, c, cfg)
		}()
	}
}

// session holds what the member reads in their terminal: the URL, refusals.
type session struct {
	mu      sync.Mutex
	ch      ssh.Channel
	pending []string
}

func (s *session) say(text string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	line := text + "\r\n"
	if s.ch == nil {
		s.pending = append(s.pending, line)
		return
	}
	_, _ = io.WriteString(s.ch, line)
}

func (s *session) attach(ch ssh.Channel) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ch = ch
	for _, line := range s.pending {
		_, _ = io.WriteString(ch, line)
	}
	s.pending = nil
}

func (g *Gateway) handle(ctx context.Context, c net.Conn, cfg *ssh.ServerConfig) {
	_ = c.SetDeadline(time.Now().Add(30 * time.Second)) // the handshake
	conn, chans, reqs, err := ssh.NewServerConn(c, cfg)
	if err != nil {
		c.Close()
		return
	}
	_ = c.SetDeadline(time.Time{})
	defer conn.Close()
	out := &session{}
	var t *tunnel
	// A connection is for one tunnel: without it soon, it's closed.
	var tunnelOpened atomic.Bool
	within := g.OpenWithin
	if within <= 0 {
		within = time.Minute
	}
	idle := time.AfterFunc(within, func() {
		if !tunnelOpened.Load() {
			out.say("No tunnel was asked for: closing. Use the command from the Tunnels page.")
			time.AfterFunc(200*time.Millisecond, func() { conn.Close() })
		}
	})
	defer idle.Stop()

	go func() {
		sessions := 0
		for nc := range chans {
			if nc.ChannelType() != "session" {
				_ = nc.Reject(ssh.Prohibited, "only tunnels here: ssh -R 80:localhost:<port>")
				continue
			}
			// One terminal per connection, to print to.
			if sessions++; sessions > 1 {
				_ = nc.Reject(ssh.Prohibited, "one session per connection")
				continue
			}
			ch, chReqs, err := nc.Accept()
			if err != nil {
				continue
			}
			go func() {
				for r := range chReqs {
					// A terminal to print to; never a shell, a command or a subsystem.
					ok := r.Type == "pty-req" || r.Type == "shell" || r.Type == "window-change"
					if r.WantReply {
						_ = r.Reply(ok, nil)
					}
				}
			}()
			out.attach(ch)
			// Ctrl+C or Ctrl+D ends it, as a terminal would.
			go func() {
				buf := make([]byte, 256)
				for {
					n, err := ch.Read(buf)
					if err != nil {
						return
					}
					for _, b := range buf[:n] {
						if b == 3 || b == 4 {
							out.say("Closing the tunnel.")
							conn.Close()
							return
						}
					}
				}
			}()
		}
	}()

	keepalive := time.NewTicker(g.keepaliveEvery())
	defer keepalive.Stop()
	go func() {
		for range keepalive.C {
			if _, _, err := conn.SendRequest("keepalive@openssh.com", true, nil); err != nil {
				conn.Close()
				return
			}
		}
	}()

	for r := range reqs {
		switch r.Type {
		case "tcpip-forward":
			if t != nil {
				_ = r.Reply(false, nil) // one tunnel per connection
				continue
			}
			var p struct {
				Addr string
				Port uint32
			}
			if ssh.Unmarshal(r.Payload, &p) != nil {
				_ = r.Reply(false, nil)
				continue
			}
			opened, err := g.open(ctx, conn, p.Addr, p.Port, out)
			if err != nil {
				_ = r.Reply(false, nil)
				out.say("Refused: " + err.Error())
				time.AfterFunc(200*time.Millisecond, func() { conn.Close() })
				continue
			}
			t = opened
			tunnelOpened.Store(true)
			var reply []byte
			if p.Port == 0 {
				reply = ssh.Marshal(struct{ Port uint32 }{t.bindPort})
			}
			_ = r.Reply(true, reply)
		case "cancel-tcpip-forward":
			_ = r.Reply(true, nil)
			conn.Close()
		case "keepalive@openssh.com":
			_ = r.Reply(true, nil)
		default:
			if r.WantReply {
				_ = r.Reply(false, nil)
			}
		}
	}

	if t != nil {
		g.drop(t)
		ended, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := g.API.Ended(ended, t.traffic()); err != nil {
			g.Log.Warn("reporting a closed tunnel", "tunnel", t.id, "error", err)
		}
	}
}

func (t *tunnel) traffic() Traffic {
	return Traffic{ID: t.id, BytesIn: t.in.Load(), BytesOut: t.out.Load()}
}

// open takes a port, asks the control plane, and starts serving visitors.
func (g *Gateway) open(ctx context.Context, conn *ssh.ServerConn, addr string, port uint32, out *session) (*tunnel, error) {
	l, listenPort, err := g.listen()
	if err != nil {
		return nil, errors.New("no port free on the gateway, try again in a minute")
	}
	ext := conn.Permissions.Extensions
	host, _, _ := net.SplitHostPort(conn.RemoteAddr().String())
	req := OpenRequest{Port: listenPort, Remote: host}
	if code := ext["code"]; code != "" {
		req.Code = code
	} else {
		req.Key, req.Name = ext["key"], ext["name"]
	}
	asked, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	res, err := g.API.Open(asked, req)
	if err != nil {
		l.Close()
		var refused Refused
		if errors.As(err, &refused) {
			return nil, refused
		}
		g.Log.Error("opening a tunnel", "error", err)
		return nil, errors.New("the control plane can't be reached, try again in a minute")
	}
	if port == 0 {
		port = 80
	}
	t := &tunnel{id: res.ID, conn: conn, listener: l, bindAddr: addr, bindPort: port, say: out.say, localPort: res.LocalPort}
	g.mu.Lock()
	g.tunnels[t.id] = t
	g.mu.Unlock()
	go g.serve(t)

	out.say("")
	if res.LocalPort > 0 {
		out.say("  Your tunnel is open: " + res.URL + "  ->  this computer's port " + strconv.Itoa(res.LocalPort))
	} else {
		out.say("  Your tunnel is open: " + res.URL)
	}
	if res.Protected {
		out.say("  Visitors need the password shown on the Tunnels page.")
	}
	out.say("  Press Ctrl+C to close it.")
	out.say("")
	return t, nil
}

// listen takes a free port in the range, on the ingress network.
func (g *Gateway) listen() (net.Listener, int, error) {
	span := g.PortMax - g.PortMin + 1
	for i := 0; i < 50; i++ {
		port := g.PortMin + rand.IntN(span)
		l, err := net.Listen("tcp", ":"+strconv.Itoa(port))
		if err == nil {
			return l, port, nil
		}
	}
	return nil, 0, errors.New("no free port")
}

// serve hands each visitor to the member's computer as a forwarded channel.
func (g *Gateway) serve(t *tunnel) {
	for {
		visitor, err := t.listener.Accept()
		if err != nil {
			return
		}
		go func() {
			defer visitor.Close()
			host, portText, _ := net.SplitHostPort(visitor.RemoteAddr().String())
			originPort, _ := strconv.Atoi(portText)
			payload := ssh.Marshal(struct {
				Addr       string
				Port       uint32
				OriginAddr string
				OriginPort uint32
			}{t.bindAddr, t.bindPort, host, uint32(originPort)})
			ch, reqs, err := t.conn.OpenChannel("forwarded-tcpip", payload)
			if err != nil {
				var refused *ssh.OpenChannelError
				if errors.As(err, &refused) {
					t.unreachable()
				}
				return
			}
			go ssh.DiscardRequests(reqs)
			defer ch.Close()
			done := make(chan struct{}, 2)
			go func() {
				_, _ = io.Copy(counted{ch, &t.in}, visitor)
				_ = ch.CloseWrite()
				done <- struct{}{}
			}()
			go func() {
				_, _ = io.Copy(counted{visitor, &t.out}, ch)
				if tc, ok := visitor.(*net.TCPConn); ok {
					_ = tc.CloseWrite()
				}
				done <- struct{}{}
			}()
			<-done
			<-done
		}()
	}
}

// counted adds each write to the tunnel's traffic as it happens: the proxy
// keeps a visitor's connection open for reuse, so counting when it closes
// showed nothing for as long as the tunnel was open.
type counted struct {
	w io.Writer
	n *atomic.Int64
}

func (c counted) Write(p []byte) (int, error) {
	n, err := c.w.Write(p)
	c.n.Add(int64(n))
	return n, err
}

func (g *Gateway) drop(t *tunnel) {
	t.listener.Close()
	g.mu.Lock()
	delete(g.tunnels, t.id)
	g.mu.Unlock()
}

// report tells the control plane what's open, every 10 s, and closes what it says to.
func (g *Gateway) report(ctx context.Context) {
	ticker := time.NewTicker(g.reportEvery())
	defer ticker.Stop()
	hostKey := ssh.FingerprintSHA256(g.Signer.PublicKey())
	for {
		g.mu.Lock()
		list := make([]Traffic, 0, len(g.tunnels))
		for _, t := range g.tunnels {
			list = append(list, t.traffic())
		}
		g.mu.Unlock()
		call, cancel := context.WithTimeout(ctx, 10*time.Second)
		close, err := g.API.Heartbeat(call, list, hostKey)
		cancel()
		if err != nil {
			g.Log.Warn("reporting tunnels", "error", err)
		}
		for _, id := range close {
			g.mu.Lock()
			t := g.tunnels[id]
			g.mu.Unlock()
			if t != nil {
				t.say("Closed from the dashboard.")
				time.AfterFunc(200*time.Millisecond, func() { t.conn.Close() })
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (g *Gateway) reportEvery() time.Duration {
	if g.ReportEvery > 0 {
		return g.ReportEvery
	}
	return 10 * time.Second
}

func (g *Gateway) keepaliveEvery() time.Duration {
	if g.KeepaliveEvery > 0 {
		return g.KeepaliveEvery
	}
	return 30 * time.Second
}

func (g *Gateway) String() string {
	return fmt.Sprintf("gateway(%d-%d)", g.PortMin, g.PortMax)
}
