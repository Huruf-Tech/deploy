package pool

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"strings"

	"github.com/Huruf-Tech/huruf-deploy/agent/internal/sh"
)

// Partition network rules (PLAN §26.3), in our own nftables table so they
// run before Docker's and a drop is final. Partition bridges are `hp-<name>`.
const table = "huruf_pool"

// The rules also load at boot, before Docker starts the partitions again,
// from our own unit. Not nftables.service: its config starts with `flush
// ruleset` and its stop flushes everything, so any restart of it (a package
// upgrade, an admin) wiped Docker's NAT and cut the partitions off.
const (
	rulesFile    = "/etc/huruf-pool.nft"
	nftablesConf = "/etc/nftables.conf"
	bootUnit     = "/etc/systemd/system/huruf-pool-rules.service"
)

const bootUnitBody = `[Unit]
Description=Huruf Deploy partition network rules
DefaultDependencies=no
After=local-fs.target
Before=docker.service network-pre.target
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'for f in ` + rulesFile + ` ` + isolateFile + `; do [ -f "$f" ] && nft -f "$f"; done; true'

[Install]
WantedBy=multi-user.target
`

// replaceTable is nft input that replaces a whole table: declaring it first
// lets the delete succeed when it doesn't exist yet.
func replaceTable(family, name, body string) string {
	t := "table " + family + " " + name
	return t + "\n" + "delete " + t + "\n" + t + " {\n" + body + "}\n"
}

// loadRules applies nft input in one transaction.
func loadRules(ctx context.Context, rules string) error {
	_, err := sh.RunInput(ctx, rules, "nft", "-f", "-")
	return err
}

// persist keeps rules for boot in `file`, loaded by our unit.
func persist(file, rules string) error {
	if err := os.WriteFile(file, []byte(rules), 0o644); err != nil {
		return err
	}
	return ensureBootUnit()
}

// ensureBootUnit installs our unit and moves machines off nftables.service:
// our includes leave its config, and it's disabled (never stopped: stopping
// it flushes) when what's left is Ubuntu's stock file, so it no longer
// restarts on upgrades. A config with someone's own rules stays enabled.
func ensureBootUnit() error {
	if current, _ := os.ReadFile(bootUnit); string(current) != bootUnitBody {
		if err := os.WriteFile(bootUnit, []byte(bootUnitBody), 0o644); err != nil {
			return err
		}
		_, _ = sh.Run(context.Background(), "systemctl", "daemon-reload")
	}
	if _, err := sh.Run(context.Background(), "systemctl", "enable", "huruf-pool-rules.service"); err != nil {
		return err
	}
	conf, err := os.ReadFile(nftablesConf)
	if err != nil {
		return nil
	}
	if left := withoutIncludes(conf); !bytes.Equal(left, conf) {
		if err := os.WriteFile(nftablesConf, left, 0o755); err != nil {
			return err
		}
		if stockConf(left) {
			_, _ = sh.Run(context.Background(), "systemctl", "disable", "nftables")
		}
	}
	return nil
}

// withoutIncludes is nftables.conf without the lines that loaded our files.
func withoutIncludes(conf []byte) []byte {
	for _, file := range []string{rulesFile, isolateFile} {
		conf = bytes.ReplaceAll(conf, []byte(`include "`+file+`"`+"\n"), nil)
	}
	return conf
}

// stockConf says whether nftables.conf holds nothing but empty tables and
// chains (Ubuntu's default): disabling its service then changes nothing.
func stockConf(conf []byte) bool {
	for _, line := range strings.Split(string(conf), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || line == "}" ||
			line == "flush ruleset" || strings.HasPrefix(line, "table ") ||
			strings.HasPrefix(line, "chain ") ||
			(strings.HasPrefix(line, "type ") && strings.Contains(line, " hook ")) {
			continue
		}
		return false
	}
	return true
}

// applyRules loads the traffic counters' table. Rentals are isolated one by
// one in their own table (isolate.go, PLAN §28).
func applyRules(ctx context.Context) error {
	rules := replaceTable("inet", table, `  chain count {
    type filter hook forward priority -20; policy accept;
  }
`)
	if err := loadRules(ctx, rules); err != nil {
		return err
	}
	return persist(rulesFile, rules)
}

// ensureCounters counts a partition's traffic to and from outside the
// machine. They live in memory: re-applied rules or a reboot restart them at
// 0, which readers treat as a reset.
func ensureCounters(ctx context.Context, name string) error {
	if _, err := sh.Run(ctx, "nft", "list", "counter", "inet", table, "out_"+name); err == nil {
		return nil
	}
	for _, rule := range [][]string{
		{"add", "counter", "inet", table, "out_" + name},
		{"add", "counter", "inet", table, "in_" + name},
		{"add", "rule", "inet", table, "count", "iifname", bridge(name), "oifname", "!=", "hp-*", "counter", "name", "out_" + name},
		{"add", "rule", "inet", table, "count", "oifname", bridge(name), "iifname", "!=", "hp-*", "counter", "name", "in_" + name},
	} {
		if _, err := sh.Run(ctx, "nft", rule...); err != nil {
			return err
		}
	}
	return nil
}

func delCounters(ctx context.Context, name string) {
	out := sh.Output(ctx, "nft", "-a", "list", "chain", "inet", table, "count")
	for _, line := range strings.Split(out, "\n") {
		if strings.Contains(line, `"`+bridge(name)+`"`) {
			if i := strings.LastIndex(line, "# handle "); i >= 0 {
				_, _ = sh.Run(ctx, "nft", "delete", "rule", "inet", table, "count", "handle", strings.TrimSpace(line[i+9:]))
			}
		}
	}
	_, _ = sh.Run(ctx, "nft", "delete", "counter", "inet", table, "out_"+name)
	_, _ = sh.Run(ctx, "nft", "delete", "counter", "inet", table, "in_"+name)
}

// readCounters is every counter's bytes (out_<name> and in_<name>), since
// its partition was created.
func readCounters(ctx context.Context) map[string]int64 {
	return parseCounters(sh.Output(ctx, "nft", "-j", "list", "table", "inet", table))
}

func parseCounters(raw string) map[string]int64 {
	var doc struct {
		Nftables []struct {
			Counter *struct {
				Name  string `json:"name"`
				Bytes int64  `json:"bytes"`
			} `json:"counter"`
		} `json:"nftables"`
	}
	counters := map[string]int64{}
	if json.Unmarshal([]byte(raw), &doc) != nil {
		return counters
	}
	for _, item := range doc.Nftables {
		if item.Counter != nil {
			counters[item.Counter.Name] = item.Counter.Bytes
		}
	}
	return counters
}
