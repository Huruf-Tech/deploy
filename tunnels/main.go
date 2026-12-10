// huruf-tunnels is the SSH tunnel gateway (PLAN §38): it runs beside Traefik
// on the control plane's machine (the `tunnels` Compose service).
package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/pem"
	"log/slog"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"

	"golang.org/x/crypto/ssh"
)

func main() {
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	env := func(key, fallback string) string {
		if v := os.Getenv(key); v != "" {
			return v
		}
		return fallback
	}
	token := os.Getenv("INGRESS_CONFIG_TOKEN")
	if token == "" {
		log.Error("INGRESS_CONFIG_TOKEN is required")
		os.Exit(1)
	}
	signer, err := hostKey(env("TUNNEL_HOST_KEY", "/data/ssh_host_ed25519_key"))
	if err != nil {
		log.Error("host key", "error", err)
		os.Exit(1)
	}
	min, _ := strconv.Atoi(env("TUNNEL_PORT_MIN", "40000"))
	max, _ := strconv.Atoi(env("TUNNEL_PORT_MAX", "44999"))
	g := &Gateway{
		API:     newHTTPAPI(env("CONTROL_PLANE_URL", "http://web:8000"), token),
		Signer:  signer,
		Log:     log,
		PortMin: min,
		PortMax: max,
	}
	addr := ":" + env("TUNNEL_SSH_PORT", "2200")
	l, err := net.Listen("tcp", addr)
	if err != nil {
		log.Error("listen", "addr", addr, "error", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	log.Info("tunnel gateway", "addr", addr, "hostKey", ssh.FingerprintSHA256(signer.PublicKey()))
	if err := g.Serve(ctx, l); err != nil {
		log.Error("serve", "error", err)
		os.Exit(1)
	}
}

// hostKey loads the gateway's Ed25519 host key, made on the first start and
// kept on its volume: members' `known_hosts` keep trusting it.
func hostKey(path string) (ssh.Signer, error) {
	if data, err := os.ReadFile(path); err == nil {
		return ssh.ParsePrivateKey(data)
	}
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	block, err := ssh.MarshalPrivateKey(key, "huruf-tunnels")
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, pem.EncodeToMemory(block), 0o600); err != nil {
		return nil, err
	}
	return ssh.NewSignerFromKey(key)
}
