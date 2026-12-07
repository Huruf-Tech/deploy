import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { entitlements } from "@/lib/services.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { registerAgent } from "@/lib/agents/servers.ts";
import "@/lib/cloud/providers.ts";
import {
  type CloudProvider,
  registerCloudProvider,
  type TCloudInstance,
} from "@/lib/cloud/provider.ts";
import { expectedOff, hoursOnPerWeek, powerEvents } from "@/lib/cloud/power.ts";
import { $planFeatures, $planLimits } from "@/schemas/billing/plan.ts";
import { seedKeys } from "./sealing_test.ts";
import { testSession } from "./_session.ts";

// Cloud machines (PLAN §33, Phase 20): a user's own connections, gated by
// plan; launching joins the agent through cloud-init; power, schedules and
// terminate go through the provider; cloud operators act on what's shared.

Deno.test("cloud: power schedule events and expected off", () => {
  const office = {
    timezone: "UTC",
    windows: [{ days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" }],
  };
  const { starts, stops } = powerEvents(office);
  assertEquals(starts, [{ minute: 540, days: [1, 2, 3, 4, 5] }]);
  assertEquals(stops, [{ minute: 1080, days: [1, 2, 3, 4, 5] }]);
  assertEquals(hoursOnPerWeek(office), 45);

  // Overnight: the stop lands on the next day.
  const night = {
    timezone: "UTC",
    windows: [{ days: [5], from: "22:00", to: "06:00" }],
  };
  assertEquals(powerEvents(night).stops, [{ minute: 360, days: [6] }]);
  // Always on: no stop at the minute a day starts again.
  const always = {
    timezone: "UTC",
    windows: [{ days: [0, 1, 2, 3, 4, 5, 6], from: "00:00", to: "00:00" }],
  };
  assertEquals(powerEvents(always).stops, []);

  const monday10 = new Date("2026-12-07T10:00:00Z");
  const monday20 = new Date("2026-12-07T20:00:00Z");
  assertEquals(expectedOff({ schedule: office }, monday10), undefined);
  assertEquals(expectedOff({ schedule: office }, monday20), "schedule");
  assertEquals(
    expectedOff({
      schedule: office,
      keepUntil: new Date("2026-12-07T21:00:00Z"),
    }, monday20),
    undefined,
  );
  assertEquals(expectedOff({ poweredOff: new Date() }), "stopped");
});

Deno.test({
  name: "cloud: connections, launch, power, schedules, operators, terminate",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("cloud-owner");
    const op = await testSession("cloud-operator");
    const plain = await testSession("cloud-member");
    const db = mongodb.db();
    const tenant = owner.tenantId;
    const { publicKey } = await seedKeys();

    // AWS, faked behind the interface.
    const calls: { fn: string; args: unknown[] }[] = [];
    const machines = new Map<string, TCloudInstance>();
    const record = (fn: string) => (...args: unknown[]) => {
      calls.push({ fn, args });
      return Promise.resolve();
    };
    const fake: CloudProvider = {
      capabilities: {
        powerSchedules: true,
        resize: true,
        growDisk: true,
        import: true,
        remoteInstall: true,
        consoleOutput: true,
      },
      verify: () => Promise.resolve({ accountId: "123456789012" }),
      regions: () => Promise.resolve(["eu-west-1", "us-east-1"]),
      sizes: (_c, _r, arch) =>
        Promise.resolve([
          { type: "t3.small", vcpu: 2, memMb: 2048, arch, monthlyUsd: 15.18 },
        ]),
      options: () =>
        Promise.resolve({ subnets: [], securityGroups: [], keyPairs: [] }),
      launch: (_c, spec) => {
        calls.push({ fn: "launch", args: [spec] });
        const id = `i-${crypto.randomUUID().replaceAll("-", "").slice(0, 17)}`;
        machines.set(id, {
          id,
          name: spec.name,
          type: spec.type,
          state: "pending",
          arch: spec.arch,
          managed: true,
        });
        return Promise.resolve({ instanceId: id });
      },
      instances: (_c, _r, ids) =>
        Promise.resolve(
          ids
            ? ids.map((id) => machines.get(id)!).filter(Boolean)
            : [...machines.values()],
        ),
      power: record("power"),
      terminate: record("terminate"),
      resize: record("resize"),
      growDisk: record("growDisk"),
      setPowerSchedule: record("setPowerSchedule"),
      consoleOutput: () => Promise.resolve("cloud-init: boot log"),
      adopt: record("adopt"),
      remoteInstall: record("remoteInstall"),
    };
    registerCloudProvider("aws", fake);
    const last = (fn: string) => calls.filter((c) => c.fn === fn).at(-1);

    const period = new ObjectId();
    const plan = async (features: object, limits: object) => {
      await db.collection("subscriptionPeriods").updateOne({ _id: period }, {
        $set: {
          tenant,
          plan: new ObjectId(),
          periodStart: new Date(Date.now() - 60_000),
          periodEnd: new Date(Date.now() + 86_400_000),
          limitsSnapshot: { ...$planLimits.parse({}), ...limits },
          featuresSnapshot: { ...$planFeatures.parse({}), ...features },
        },
      }, { upsert: true });
      entitlements.invalidate(tenant);
    };
    const keys = {
      mode: "keys",
      accessKeyId: "AKIAEXAMPLEEXAMPLE01",
      secretAccessKey: "secretsecretsecretsecret",
    };
    const as =
      (who: typeof owner) => (method: string, path: string, body?: unknown) =>
        who.call(method, path, body, { "x-tenant-id": owner.tenant });
    const join = async (who: typeof owner, role: string) => {
      const invite = await owner.call("POST", "/tenantInvites/api", {
        email: who.email,
        role,
        url: "http://localhost/invite/{{_id}}",
      });
      assertEquals(invite.status, 200, JSON.stringify(invite.json));
      const joined = await who.call("POST", "/tenantMembers/api", {
        invite: invite.json._id,
      });
      assertEquals(joined.status, 200, JSON.stringify(joined.json));
      return String(
        (await db.collection("tenantMembers").findOne({
          tenant,
          user: who.user,
        }))!._id,
      );
    };

    let connection = "";
    let server: ObjectId;
    const mails: { to?: string; subject?: string }[] = [];
    Mailer.onSendMail = (mail) => void mails.push(mail);
    const mailed = async (subject: RegExp) => {
      // Activity emails are sent without holding up the request.
      await new Promise((r) => setTimeout(r, 50));
      return mails.some((m) => subject.test(m.subject ?? ""));
    };

    try {
      await t.step("connecting needs a plan that includes it", async () => {
        const res = await owner.call("POST", "/clouds/api", {
          name: "Main AWS",
          provider: "aws",
          auth: keys,
        });
        assertEquals(res.status, 403);
        assertEquals(
          (await owner.call("GET", "/clouds/api/plan")).json.enabled,
          false,
        );

        await plan({ cloudMachines: true }, {
          cloudConnections: 1,
          cloudMachines: 5,
        });
        // Every cloud change needs a 2FA code from the last 10 minutes.
        const unconfirmed = await owner.call("POST", "/clouds/api", {
          name: "Main AWS",
          provider: "aws",
          auth: keys,
        });
        assertEquals(unconfirmed.status, 403);
        assertEquals(unconfirmed.json.code, "STEP_UP_REQUIRED");
        await owner.stepUp();
        await op.stepUp();
        const made = await owner.call("POST", "/clouds/api", {
          name: "Main AWS",
          provider: "aws",
          auth: keys,
        });
        assertEquals(made.status, 200, JSON.stringify(made.json));
        connection = made.json._id;
        const second = await owner.call("POST", "/clouds/api", {
          name: "Other",
          provider: "aws",
          auth: keys,
        });
        assertEquals(second.status, 403, "one connection on this plan");
        assert(await mailed(/Cloud connection "Main AWS" added/));
      });

      await t.step(
        "a connection keeps its sign-in apart from its Servers settings",
        async () => {
          const got = await owner.call("GET", `/clouds/api/${connection}`);
          assertEquals(got.json.accountId, "123456789012");
          assert(got.json.verifiedAt);
          assertEquals(got.json.auth.mode, "keys");
          assertEquals(got.json.auth.secretEnc, undefined);
          const saved = await owner.call("PATCH", `/clouds/api/${connection}`, {
            servers: {
              defaults: {
                region: "eu-west-1",
                instanceType: "t3.small",
                arch: "amd64",
                diskGb: 30,
                ubuntu: "24.04",
                tags: { team: "web" },
                allowedTypes: ["t3.small"],
              },
            },
          });
          assertEquals(saved.status, 200, JSON.stringify(saved.json));
          const after = await owner.call("GET", `/clouds/api/${connection}`);
          assertEquals(after.json.features.servers.defaults.diskGb, 30);
          // Someone else's connection doesn't exist for them.
          assertEquals(
            (await plain.call("GET", `/clouds/api/${connection}`)).status,
            404,
          );
        },
      );

      await t.step("launching joins the agent through cloud-init", async () => {
        const res = await owner.call("POST", "/cloudMachines/api/launch", {
          connection,
          region: "eu-west-1",
          instanceType: "t3.small",
          arch: "amd64",
          diskGb: 30,
          name: "web-1",
          direct: true,
          schedule: {
            timezone: "UTC",
            windows: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "20:00" }],
          },
        });
        assertEquals(res.status, 200, JSON.stringify(res.json));
        const spec = last("launch")!.args[0] as {
          userData: string;
          tags: Record<string, string>;
        };
        assertEquals(spec.tags.team, "web");
        assertEquals(spec.tags["huruf-deploy:workspace"], owner.tenant);
        const token = spec.userData.match(/'--join-token' '([^']+)'/)?.[1];
        assert(token, "the join token is in the user data");
        assert(last("setPowerSchedule"), "the schedule is saved in the cloud");
        assert(await mailed(/Machine "web-1" \(t3.small\) launched/));

        const progress = await owner.call(
          "GET",
          `/cloudMachines/api/launch/${res.json.session}`,
        );
        assertMatch(progress.json.steps[0].message, /Launched i-/);

        const hello = await registerAgent(
          {
            tenant: owner.tenant,
            signPublicKey: "sign-cloud-web-1",
            boxPublicKey: publicKey,
            joinToken: token,
            inventory: {
              hostname: "ip-10-0-0-5",
              os: "Ubuntu 24.04",
              arch: "amd64",
              cpuCores: 2,
              memory: 2 * 2 ** 30,
              disk: 30 * 2 ** 30,
              agentVersion: "0.1.22",
            },
          },
          `fp-cloud-web-1-${tenant}`,
          null,
        );
        server = new ObjectId(hello.server);
        const doc = await db.collection("servers").findOne({ _id: server });
        assertEquals(doc!.name, "web-1");
        assertEquals(doc!.installMethod, "cloud");
        assertEquals(doc!.provider.kind, "direct");
        assertEquals(doc!.cloud.launchedByUs, true);
        assert(doc!.cloud.schedule);
      });

      await t.step("power: a stop is expected, not an outage", async () => {
        const info = await owner.call(
          "GET",
          `/cloudMachines/api/servers/${server}`,
        );
        assertEquals(info.status, 200, JSON.stringify(info.json));
        assertEquals(info.json.can, { power: true, manage: true });
        assertEquals(info.json.monthlyUsd, 15.18);

        const stop = await owner.call(
          "POST",
          `/cloudMachines/api/servers/${server}/power`,
          { action: "stop" },
        );
        assertEquals(stop.status, 200, JSON.stringify(stop.json));
        const live = await owner.call("GET", "/servers/api/live/status");
        const row = live.json.find((r: { server: string }) =>
          r.server === String(server)
        );
        assertEquals(row.expectedOff, "stopped");

        await owner.call("POST", `/cloudMachines/api/servers/${server}/power`, {
          action: "start",
        });
        const doc = await db.collection("servers").findOne({ _id: server });
        assertEquals(doc!.cloud.poweredOff, undefined);
      });

      await t.step(
        "cloud operators see only what's shared with them",
        async () => {
          const memberId = await join(plain, "member");
          const operatorId = await join(op, "cloudOperator");
          const grant = (
            member: string,
            { target, ...rest }: { target: unknown } & Record<string, unknown>,
          ) =>
            owner.call("POST", `/access/api/members/${member}/grants`, {
              targets: [target],
              ...rest,
            });
          const share = {
            target: { kind: "cloudConnection", id: connection },
            level: "power",
          };

          assertEquals((await grant(memberId, share)).status, 400);
          assertEquals(
            (await as(op)("GET", "/cloudMachines/api/connections")).json,
            [],
          );
          assertEquals((await grant(operatorId, share)).status, 200);
          const listed = await as(op)("GET", "/cloudMachines/api/connections");
          assertEquals(listed.json.length, 1);
          assertEquals(listed.json[0].launch, false);

          // Power needs the server too.
          const power = () =>
            as(op)("POST", `/cloudMachines/api/servers/${server}/power`, {
              action: "reboot",
            });
          assertEquals((await power()).status, 404);
          await grant(operatorId, {
            target: { kind: "server", id: String(server) },
            level: "view",
          });
          assertEquals((await power()).status, 200);
          assert(await mailed(/rebooted by a cloud operator/));
          // Never the schedule, size or life of a machine.
          assertEquals(
            (await as(op)(
              "PUT",
              `/cloudMachines/api/servers/${server}/schedule`,
              {
                schedule: null,
              },
            )).status,
            403,
          );
          // Launching needs Launch, within the allowed sizes.
          const launch = (instanceType: string) =>
            as(op)("POST", "/cloudMachines/api/launch", {
              connection,
              region: "eu-west-1",
              instanceType,
              arch: "amd64",
              diskGb: 20,
              name: "op-1",
            });
          assertEquals((await launch("t3.small")).status, 404);
          await grant(operatorId, { ...share, level: "launch" });
          assertEquals((await launch("m7i.large")).status, 403);
        },
      );

      await t.step(
        "schedules: saved in the cloud, off outside them",
        async () => {
          const res = await owner.call(
            "PUT",
            `/cloudMachines/api/servers/${server}/schedule`,
            {
              schedule: {
                timezone: "UTC",
                windows: [{ days: [0], from: "00:00", to: "00:15" }],
              },
            },
          );
          assertEquals(res.status, 200, JSON.stringify(res.json));
          const saved = last("setPowerSchedule")!.args;
          assertEquals(
            saved[2],
            (await db.collection("servers").findOne({
              _id: server,
            }))!.cloud.instanceId,
          );
          const keep = await owner.call(
            "PUT",
            `/cloudMachines/api/servers/${server}/keepRunning`,
            { until: new Date(Date.now() + 3_600_000).toISOString() },
          );
          assertEquals(keep.status, 200, JSON.stringify(keep.json));
          assert(last("setPowerSchedule")!.args[4], "the stops wait till then");
        },
      );

      await t.step(
        "import: a server at the same address is matched",
        async () => {
          const id = "i-0abc123def4567890";
          machines.set(id, {
            id,
            type: "t3.medium",
            state: "running",
            arch: "amd64",
            publicIp: "198.51.100.7",
            managed: false,
          });
          const manual = new ObjectId();
          await db.collection("servers").insertOne({
            _id: manual,
            tenant,
            name: "old-box",
            status: "active",
            provider: { kind: "machine" },
            identity: { fingerprint: String(manual) },
            inventory: { hostname: "old-box", publicIp: "198.51.100.7" },
            createdAt: new Date(),
          });
          const list = await owner.call(
            "GET",
            `/cloudMachines/api/instances?connection=${connection}&region=eu-west-1`,
          );
          const row = list.json.find((i: { id: string }) => i.id === id);
          assertEquals(row.match._id, String(manual));
          const linked = await owner.call("POST", "/cloudMachines/api/link", {
            connection,
            region: "eu-west-1",
            instanceId: id,
            server: String(manual),
          });
          assertEquals(linked.status, 200, JSON.stringify(linked.json));
          assert(last("adopt"), "tagged as ours");
          await owner.call(
            "POST",
            `/cloudMachines/api/servers/${manual}/unlink`,
          );
          const doc = await db.collection("servers").findOne({ _id: manual });
          assertEquals(doc!.cloud, undefined);
        },
      );

      await t.step("terminating, with a fresh 2FA code", async () => {
        const path = `/cloudMachines/api/servers/${server}/terminate`;
        await db.collection("stepUps").deleteMany({});
        const refused = await owner.call("POST", path);
        assertEquals(refused.status, 403);
        assertEquals(refused.json.code, "STEP_UP_REQUIRED");
        await owner.stepUp();
        const done = await owner.call("POST", path);
        assertEquals(done.status, 200, JSON.stringify(done.json));
        assert(last("terminate"));
        assertEquals(
          await db.collection("servers").countDocuments({ _id: server }),
          0,
        );
        assert(await mailed(/"web-1" \(i-[0-9a-f]+\) terminated/));
      });
    } finally {
      Mailer.onSendMail = undefined;
      await Promise.all([
        db.collection("servers").deleteMany({ tenant }),
        db.collection("serverLeases").deleteMany({ tenant }),
        db.collection("agentCommands").deleteMany({ tenant }),
        db.collection("bootstrapSessions").deleteMany({ tenant }),
        db.collection("cloudConnections").deleteMany({ user: owner.user }),
        db.collection("subscriptionPeriods").deleteMany({ _id: period }),
        db.collection("accessGrants").deleteMany({ tenant }),
        db.collection("securityEvents").deleteMany({ tenant }),
      ]);
      for (const s of [owner, op, plain]) await s.cleanup();
    }
  },
});
