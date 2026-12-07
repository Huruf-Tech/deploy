package pool

import "testing"

// Ubuntu 24.04's /etc/nftables.conf, with the include an older agent added.
const ubuntuConf = `#!/usr/sbin/nft -f

flush ruleset

table inet filter {
	chain input {
		type filter hook input priority filter;
	}
	chain forward {
		type filter hook forward priority filter;
	}
	chain output {
		type filter hook output priority filter;
	}
}
include "/etc/huruf-pool.nft"
include "/etc/huruf-isolate.nft"
`

func TestMovingOffNftablesService(t *testing.T) {
	left := withoutIncludes([]byte(ubuntuConf))
	if string(left) == ubuntuConf || len(left) != len(ubuntuConf)-len(`include "/etc/huruf-pool.nft"`+"\n")-len(`include "/etc/huruf-isolate.nft"`+"\n") {
		t.Fatalf("includes not removed:\n%s", left)
	}
	if !stockConf(left) {
		t.Fatal("Ubuntu's stock config should be recognized: its service gets disabled")
	}
	own := string(left) + "table inet mine {\n  chain input {\n    type filter hook input priority 0;\n    tcp dport 22 accept\n  }\n}\n"
	if stockConf([]byte(own)) {
		t.Fatal("a config with someone's own rules must keep its service")
	}
}
