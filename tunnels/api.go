package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// API is what the gateway asks the control plane (PLAN §38.6).
type API interface {
	// Open asks whether this tunnel may open; its error is a message for the member.
	Open(ctx context.Context, r OpenRequest) (OpenResult, error)
	// Heartbeat reports the tunnels held; the answer names those to close.
	Heartbeat(ctx context.Context, tunnels []Traffic, hostKey string) ([]string, error)
	// Ended says a member's connection is over.
	Ended(ctx context.Context, t Traffic) error
}

type OpenRequest struct {
	Code   string `json:"code,omitempty"`
	Key    string `json:"key,omitempty"`
	Name   string `json:"name,omitempty"`
	Port   int    `json:"port"`
	Remote string `json:"remote,omitempty"`
}

type OpenResult struct {
	ID        string `json:"id"`
	URL       string `json:"url"`
	Protected bool   `json:"protected,omitempty"`
	// The app's port on the member's computer, when their code said it.
	LocalPort int `json:"localPort,omitempty"`
}

type Traffic struct {
	ID       string `json:"id"`
	BytesIn  int64  `json:"bytesIn"`
	BytesOut int64  `json:"bytesOut"`
}

// Refused is the control plane saying no: its message goes to the member.
type Refused struct{ Message string }

func (r Refused) Error() string { return r.Message }

// httpAPI calls the control plane's ingress routes with the ingress token.
type httpAPI struct {
	base   string
	token  string
	client *http.Client
}

func newHTTPAPI(base, token string) *httpAPI {
	return &httpAPI{base: strings.TrimRight(base, "/"), token: token,
		client: &http.Client{Timeout: 15 * time.Second}}
}

func (a *httpAPI) post(ctx context.Context, path string, body, out any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.base+"/ingress/api"+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("content-type", "application/json")
	req.Header.Set("X-Ingress-Token", a.token)
	res, err := a.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if res.StatusCode >= 400 && res.StatusCode < 500 {
		// Thunder answers a refusal as text, or JSON with a message.
		var m struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(raw, &m) == nil && m.Message != "" {
			return Refused{m.Message}
		}
		return Refused{strings.TrimSpace(string(raw))}
	}
	if res.StatusCode >= 300 {
		return fmt.Errorf("control plane %s: %d %s", path, res.StatusCode, strings.TrimSpace(string(raw)))
	}
	if out == nil {
		return nil
	}
	return json.Unmarshal(raw, out)
}

func (a *httpAPI) Open(ctx context.Context, r OpenRequest) (OpenResult, error) {
	var out OpenResult
	err := a.post(ctx, "/tunnels/open", r, &out)
	if err == nil && out.ID == "" {
		err = errors.New("control plane: no tunnel id")
	}
	return out, err
}

func (a *httpAPI) Heartbeat(ctx context.Context, tunnels []Traffic, hostKey string) ([]string, error) {
	var out struct {
		Close []string `json:"close"`
	}
	if tunnels == nil {
		tunnels = []Traffic{}
	}
	err := a.post(ctx, "/tunnels/heartbeat", map[string]any{"tunnels": tunnels, "hostKey": hostKey}, &out)
	return out.Close, err
}

func (a *httpAPI) Ended(ctx context.Context, t Traffic) error {
	return a.post(ctx, "/tunnels/ended", t, nil)
}
