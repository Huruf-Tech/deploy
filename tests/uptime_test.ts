import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";

// The uptime page and public status widgets (PLAN §39.5, Phase 28c).

Deno.test({
  name: "uptime: the page, widgets and their public page",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const session = await testSession("uptime");
    const { call, tenantId, user } = session;
    const d = mongodb.db();
    const project = new ObjectId();
    const server = new ObjectId();
    const release = new ObjectId();
    const now = Date.now();
    const HOUR = 3_600_000;

    try {
      await d.collection("projects").insertOne({
        _id: project,
        tenant: tenantId,
        name: "Storefront",
        slug: "storefront",
        kind: "app",
        source: { type: "image", image: "nginx" },
        build: {
          mode: "dockerfile",
          rootDir: "",
          dockerfilePath: "",
          composePath: "",
        },
        runtime: { port: 80, memLimitMb: 160 },
        activeRelease: release,
        servers: [server],
        placedOn: [],
        replicasPerServer: 1,
        volumes: [],
        deployStrategy: "rolling",
        status: "running",
        createdBy: user,
        createdAt: new Date(now - 10 * 24 * HOUR),
        updatedAt: new Date(),
      });
      await d.collection("servers").insertOne({
        _id: server,
        tenant: tenantId,
        name: "uptime-test",
        inventory: { cpuCores: 2, memory: 4 * 2 ** 30, disk: 40 * 2 ** 30 },
      });
      // Two services, each limited to 160 MB: 320 MB in all.
      await d.collection("releases").insertOne({
        _id: release,
        tenant: tenantId,
        project,
        services: ["web", "worker"],
      });
      // Down for an hour, 2 days ago.
      await d.collection("projectOutages").insertOne({
        tenant: tenantId,
        project,
        from: new Date(now - 49 * HOUR),
        to: new Date(now - 48 * HOUR),
        cause: "replicas",
        detail: "web: GET / returned 502",
        expiresAt: new Date(now + 100 * 24 * HOUR),
      });
      await d.collection("projectUsage").insertOne({
        tenant: tenantId,
        project,
        server: new ObjectId(),
        hour: new Date(Math.floor(now / HOUR) * HOUR - HOUR),
        cpu: 0.5,
        mem: 300 * 2 ** 20,
        disk: 2 * 2 ** 30,
        expiresAt: new Date(now + 90 * 24 * HOUR),
      });

      await t.step("the page: status, uptime, the last 90 days", async () => {
        const res = await call("GET", "/uptime/api");
        assertEquals(res.status, 200, JSON.stringify(res.json));
        const [p] = res.json.projects;
        assertEquals([p.name, p.status], ["Storefront", "up"]);
        assertEquals(p.uptime.day, 100);
        // One hour of 7 days.
        assertEquals(p.uptime.week, Math.round(100_000 * (1 - 1 / 168)) / 1000);
        assertEquals(p.days.length, 90);
        assertEquals(p.days[0].uptime, null, "before it existed");
        assertEquals(p.incidents[0].cause, "replicas");
        assertEquals(p.usage.cpu, 0.5);
        assertEquals(p.limits.cpu, 2, "no CPU limit: its server's cores");
      });

      let token = "";
      let widget = "";
      await t.step("a widget shows what its maker picked", async () => {
        const made = await call("POST", "/statusWidgets/api", {
          project: String(project),
          shows: ["status", "uptime", "bars", "memory", "storage"],
        });
        assertEquals(made.status, 200, JSON.stringify(made.json));
        widget = made.json._id;
        assertMatch(made.json.url, /\/status\/embed\/[\w-]{32}$/);
        assertMatch(made.json.embed, /^<iframe src="http.+\/status\/embed\//);
        token = made.json.url.split("/").at(-1);

        // No sign-in: a guest loads it.
        const page = await call("GET", `/status/embed/${token}`, undefined, {
          cookie: "",
          "x-tenant-id": "",
        });
        assertEquals(page.status, 200);
        assertMatch(
          page.headers.get("content-security-policy")!,
          /frame-ancestors \*/,
        );
        const html = String(page.json ?? "");
        assertMatch(html, /Storefront/);
        assertMatch(html, /Operational/);
        // Against its limit, else its server; red from 90%.
        assertMatch(
          html,
          /class="hot bad">300 MB <span class="muted">\/ 320 MB/,
        );
        assertMatch(html, /2 GB <span class="muted">\/ 40 GB/);
        assert(!html.includes("Recent incidents"), "not picked");
        assert(!html.includes("<script"), "no scripts");
      });

      await t.step("the same picks as JSON, for a site's own UI", async () => {
        const guest = { cookie: "", "x-tenant-id": "" };
        const res = await call(
          "GET",
          `/status/json/${token}`,
          undefined,
          guest,
        );
        assertEquals(res.status, 200);
        assert(res.headers.get("access-control-allow-origin"), "CORS open");
        const data = res.json;
        assertEquals(
          Object.keys(data).sort(),
          [
            "days",
            "memory",
            "name",
            "status",
            "storage",
            "updatedAt",
            "uptime",
          ],
        );
        assertEquals(data.status, "up");
        assertEquals(data.days.length, 90);
        assertEquals(data.memory.total, 320 * 2 ** 20);
        assertEquals(data.storage.total, 40 * 2 ** 30);
        const missing = await call(
          "GET",
          "/status/json/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
          undefined,
          guest,
        );
        assertEquals(missing.status, 404);
      });

      await t.step("styled to match the site that embeds it", async () => {
        const made = await call("POST", "/statusWidgets/api", {
          project: String(project),
          shows: ["status", "bars"],
          style: { fg: "#112233", font: "Inter, system-ui", radius: 6 },
        });
        assertEquals(made.status, 200, JSON.stringify(made.json));
        assertEquals(made.json.style.radius, 6);
        const path = new URL(made.json.url).pathname;
        const guest = { cookie: "", "x-tenant-id": "" };
        const page = String(
          (await call("GET", path, undefined, guest)).json,
        );
        assertMatch(page, /--fg:#112233/);
        assertMatch(page, /--font:Inter, system-ui/);
        assertMatch(page, /--radius:6px/);

        // The link overrides it; a value that could break out is ignored.
        const styled = String(
          (await call(
            "GET",
            `${path}?bg=transparent&fg=%23abcdef&theme=dark&muted=red;}body{x:y`,
            undefined,
            guest,
          )).json,
        );
        assertMatch(styled, /--bg:transparent/);
        assertMatch(styled, /--fg:#abcdef/);
        assertMatch(styled, /color-scheme:dark/);
        assert(!styled.includes("body{x:y"), "injection ignored");

        const bad = await call("POST", "/statusWidgets/api", {
          project: String(project),
          style: { bg: "red;}" },
        });
        assertEquals(bad.status, 400);
      });

      await t.step("an unknown token: not found", async () => {
        const page = await call(
          "GET",
          "/status/embed/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
          undefined,
          { cookie: "", "x-tenant-id": "" },
        );
        assertEquals(page.status, 404);
      });

      await t.step("changed, then removed", async () => {
        const changed = await call("PATCH", `/statusWidgets/api/${widget}`, {
          shows: ["status", "incidents"],
          theme: "dark",
        });
        assertEquals(changed.status, 200, JSON.stringify(changed.json));
        assertEquals(changed.json.shows, ["status", "incidents"]);
        assertEquals(
          (await call("DELETE", `/statusWidgets/api/${widget}`)).status,
          200,
        );
        assertEquals(
          await d.collection("statusWidgets").countDocuments({ token }),
          0,
        );
      });
    } finally {
      await Promise.all(
        [
          "projects",
          "projectOutages",
          "projectUsage",
          "statusWidgets",
          "servers",
          "releases",
        ].map((
          name,
        ) => d.collection(name).deleteMany({ tenant: tenantId })),
      );
      await session.cleanup();
    }
  },
});
