import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";
import { localTime } from "@/lib/access/access.ts";
import { auditSettled } from "@/lib/audit/audit.ts";

// Access per server and project (PLAN §32): members start with nothing and
// see and act only on what they're given, during their working hours; a
// lead passes on part of theirs, and their team goes when they go.

type TSession = Awaited<ReturnType<typeof testSession>>;

Deno.test({
  name: "access: grants, folders, machines, leads and working hours",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("acc-owner");
    const plain = await testSession("acc-member");
    const lead = await testSession("acc-lead");
    const team = await testSession("acc-team");
    const denied = await testSession("acc-denied");
    const db = mongodb.db();
    const tenant = owner.tenantId;

    // Servers: a machine with a partition, one in a folder, one loose.
    const [machine, partition, inFolder, loose] = [1, 2, 3, 4].map(() =>
      new ObjectId()
    );
    const serverFolder = new ObjectId();
    const projectFolder = new ObjectId();
    const [onPartition, onLoose, foldered] = [1, 2, 3].map(() =>
      new ObjectId()
    );
    const now = new Date();
    const server = (_id: ObjectId, name: string, extra = {}) => ({
      _id,
      tenant,
      name,
      status: "active",
      identity: { fingerprint: String(_id) },
      inventory: { hostname: name },
      createdAt: now,
      ...extra,
    });
    const project = (
      _id: ObjectId,
      slug: string,
      on: ObjectId,
      extra = {},
    ) => ({
      _id,
      tenant,
      name: slug,
      slug,
      kind: "app",
      source: { type: "image", image: "nginx" },
      build: {
        mode: "dockerfile",
        rootDir: "",
        dockerfilePath: "",
        composePath: "",
      },
      runtime: { port: 80 },
      servers: [on],
      placedOn: [on],
      replicasPerServer: 1,
      volumes: [],
      deployStrategy: "rolling",
      status: "running",
      createdBy: owner.user,
      createdAt: now,
      updatedAt: now,
      ...extra,
    });

    const join = async (
      who: TSession,
      inviter: TSession,
      role: string,
    ) => {
      const invite = await inviter.call("POST", "/tenantInvites/api", {
        email: who.email,
        role,
        url: "http://localhost/invite/{{_id}}",
      }, { "x-tenant-id": owner.tenant });
      assertEquals(invite.status, 200, JSON.stringify(invite.json));
      const joined = await who.call("POST", "/tenantMembers/api", {
        invite: invite.json._id,
      });
      assertEquals(joined.status, 200, JSON.stringify(joined.json));
      const member = await db.collection("tenantMembers").findOne({
        tenant,
        user: who.user,
      });
      return {
        id: String(member!._id),
        call: (method: string, path: string, body?: unknown) =>
          who.call(method, path, body, { "x-tenant-id": owner.tenant }),
      };
    };
    const ids = (res: { json: unknown }) =>
      ((res.json as { results?: { _id: string }[] }).results ??
        (res.json as { _id: string }[])).map((x) => String(x._id)).sort();
    // One target per call here; the route takes several (`targets`).
    const grant = (
      by: TSession,
      member: string,
      { target, ...rest }: { target?: unknown } & Record<string, unknown>,
    ) =>
      by.call(
        "POST",
        `/access/api/members/${member}/grants`,
        target ? { targets: [target], ...rest } : rest,
        { "x-tenant-id": owner.tenant },
      );

    try {
      await db.collection("servers").insertMany([
        server(machine, "machine", { provider: { kind: "machine" } }),
        server(partition, "partition", {
          provider: { kind: "partition", host: machine },
        }),
        server(inFolder, "in-folder", { group: serverFolder }),
        server(loose, "loose"),
      ]);
      await db.collection("serverGroups").insertOne({
        _id: serverFolder,
        tenant,
        name: "Client A",
      });
      await db.collection("projectGroups").insertOne({
        _id: projectFolder,
        tenant,
        name: "Shop",
      });
      await db.collection("projects").insertMany([
        project(onPartition, "on-partition", partition),
        project(onLoose, "on-loose", loose),
        project(foldered, "foldered", inFolder, { group: projectFolder }),
      ]);
      await owner.call("POST", "/variables/api", {
        scope: "project",
        project: String(onPartition),
        key: "DB_PASSWORD",
        value: "s3cret",
        isSecret: true,
      });

      const m = await join(plain, owner, "member");
      const l = await join(lead, owner, "lead");

      await t.step("a new member sees nothing", async () => {
        assertEquals(ids(await m.call("GET", "/servers/api")), []);
        assertEquals((await m.call("GET", "/projects/api")).json, []);
        assertEquals(ids(await m.call("GET", "/serverGroups/api")), []);
        assertEquals(
          (await m.call("GET", `/projects/api/${onLoose}`)).status,
          404,
        );
        assertEquals(
          (await m.call("POST", "/streams/api/metrics", {
            server: String(loose),
          }))
            .status,
          404,
        );
        assertEquals((await m.call("GET", "/networks/api")).status, 403);
        assertEquals((await m.call("GET", "/access/api/members")).status, 403);
        const me = await m.call("GET", "/access/api/me");
        assertEquals(me.json.owner, false);
        assertEquals(me.json.servers, []);
      });

      await t.step("a folder and a project, at View", async () => {
        assertEquals(
          (await grant(owner, m.id, {
            target: { kind: "serverFolder", id: String(serverFolder) },
            level: "view",
          })).status,
          200,
        );
        await grant(owner, m.id, {
          target: { kind: "project", id: String(onLoose) },
          level: "view",
        });
        assertEquals(ids(await m.call("GET", "/servers/api")), [
          String(inFolder),
        ]);
        assertEquals(ids(await m.call("GET", "/serverGroups/api")), [
          String(serverFolder),
        ]);
        // View on a server isn't its projects; the project grant is.
        assertEquals(ids(await m.call("GET", "/projects/api")), [
          String(onLoose),
        ]);
        assertEquals(
          (await m.call("POST", `/projects/api/${onLoose}/restart`)).status,
          403,
        );
        assertEquals(
          (await m.call("PATCH", `/projects/api/${onLoose}`, {
            group: String(projectFolder),
          })).status,
          403,
        );
      });

      await t.step(
        "a machine with Shell covers its partitions and their secrets",
        async () => {
          await grant(owner, m.id, {
            target: { kind: "server", id: String(machine) },
            level: "deploy",
            shell: true,
          });
          assertEquals(
            ids(await m.call("GET", "/servers/api")),
            [
              String(machine),
              String(partition),
              String(inFolder),
            ].sort(),
          );
          assert(
            ids(await m.call("GET", "/projects/api")).includes(
              String(onPartition),
            ),
          );
          await plain.stepUp();
          const list = await m.call(
            "GET",
            `/variables/api?scope=project&project=${onPartition}`,
          );
          const secret = list.json.find((v: { key: string }) =>
            v.key === "DB_PASSWORD"
          );
          const revealed = await m.call(
            "POST",
            `/variables/api/${secret._id}/reveal`,
            {
              scope: "project",
              project: String(onPartition),
            },
          );
          assertEquals(revealed.status, 200, JSON.stringify(revealed.json));
          // Shared variables: read, not change.
          assertEquals(
            (await m.call("POST", "/variables/api", {
              scope: "tenant",
              key: "SHARED",
              value: "x",
            })).status,
            403,
          );
        },
      );

      await t.step(
        "working hours close everything; Allow now opens it",
        async () => {
          const { day } = localTime(new Date(), "UTC");
          const set = await owner.call(
            "PUT",
            `/access/api/members/${m.id}/schedule`,
            {
              schedule: {
                timezone: "UTC",
                windows: [{
                  days: [(day + 3) % 7],
                  from: "09:00",
                  to: "10:00",
                }],
              },
            },
            { "x-tenant-id": owner.tenant },
          );
          assertEquals(set.status, 200, JSON.stringify(set.json));
          const closed = await m.call("GET", "/servers/api");
          assertEquals(closed.status, 403);
          assertEquals(closed.json.code, "OUTSIDE_SCHEDULE");
          assertMatch(closed.json.opensAt, /T09:00:00/);
          // One audit entry an hour per member, not one per refusal (PLAN §35.4).
          await m.call("GET", "/servers/api");
          await auditSettled();
          const outside = await db.collection("auditEvents").find({
            tenant,
            code: "OUTSIDE_SCHEDULE",
          }).toArray();
          assertEquals(outside.length, 1);
          assertEquals(outside[0].action, "servers.get");
          assertEquals(outside[0].status, 403);
          assertEquals(
            (await m.call("GET", "/access/api/me")).json.open,
            false,
          );

          await owner.call("PUT", `/access/api/members/${m.id}/allowNow`, {
            hours: 1,
          }, { "x-tenant-id": owner.tenant });
          assertEquals((await m.call("GET", "/servers/api")).status, 200);
          await owner.call("PUT", `/access/api/members/${m.id}/schedule`, {
            schedule: null,
          }, { "x-tenant-id": owner.tenant });
        },
      );

      await t.step(
        "several at once, Deny, and a server without its projects",
        async () => {
          const d = await join(denied, owner, "member");
          const projectsOf = async () =>
            ids(await d.call("GET", "/projects/api"));
          assertEquals(
            (await grant(owner, d.id, {
              targets: [
                { kind: "server", id: String(loose) },
                { kind: "server", id: String(inFolder) },
              ],
              level: "deploy",
            })).status,
            200,
          );
          assertEquals(
            await projectsOf(),
            [String(onLoose), String(foldered)].sort(),
          );

          // Deny wins over the server's Deploy, for that project only.
          await grant(owner, d.id, {
            target: { kind: "project", id: String(foldered) },
            level: "deny",
          });
          assertEquals(await projectsOf(), [String(onLoose)]);
          assertEquals(
            (await d.call("GET", `/projects/api/${foldered}`)).status,
            404,
          );
          // A denied server goes, with the projects reached through it.
          await grant(owner, d.id, {
            target: { kind: "server", id: String(loose) },
            level: "deny",
          });
          assertEquals(ids(await d.call("GET", "/servers/api")), [
            String(inFolder),
          ]);
          assertEquals(await projectsOf(), []);
          // "All" can't be denied: that's no grant at all.
          assertEquals(
            (await grant(owner, d.id, {
              target: { kind: "allProjects" },
              level: "deny",
            })).status,
            400,
          );

          // The same target again replaces the deny: the server, without its projects.
          await grant(owner, d.id, {
            target: { kind: "server", id: String(loose) },
            level: "deploy",
            projects: false,
          });
          assert(
            ids(await d.call("GET", "/servers/api")).includes(String(loose)),
          );
          assertEquals(await projectsOf(), []);
          const detail = await owner.call(
            "GET",
            `/access/api/members/${d.id}`,
            undefined,
            { "x-tenant-id": owner.tenant },
          );
          const levels = detail.json.access.map((
            g: { name: string; level: string; projects?: boolean },
          ) => `${g.name}:${g.level}:${g.projects ?? true}`).sort();
          assertEquals(levels, [
            "foldered:deny:true",
            "in-folder:deploy:true",
            "loose:deploy:false",
          ]);
        },
      );

      await t.step("a lead shares within what they may share", async () => {
        await grant(owner, l.id, {
          target: { kind: "server", id: String(loose) },
          level: "deploy",
          share: true,
        });
        await grant(owner, l.id, {
          target: { kind: "server", id: String(inFolder) },
          level: "deploy",
        });
        const tm = await join(team, lead, "member");
        // A lead manages only their own team.
        assertEquals(ids(await l.call("GET", "/access/api/members")), [tm.id]);
        assertEquals(
          (await grant(lead, tm.id, {
            target: { kind: "server", id: String(loose) },
            level: "view",
          })).status,
          200,
        );
        assertEquals(
          (await grant(lead, tm.id, {
            target: { kind: "server", id: String(inFolder) },
            level: "view",
          })).status,
          403,
          "not shareable",
        );
        assertEquals(
          (await grant(lead, tm.id, {
            target: { kind: "server", id: String(loose) },
            level: "deploy",
            shell: true,
          })).status,
          403,
          "the lead has no shell",
        );
        assertEquals(ids(await tm.call("GET", "/servers/api")), [
          String(loose),
        ]);

        // Narrowing the lead narrows the team.
        await grant(owner, l.id, {
          target: { kind: "server", id: String(loose) },
          level: "deploy",
        });
        assertEquals(ids(await tm.call("GET", "/servers/api")), []);

        // Removing the lead removes the team (thunder-core).
        assertEquals(
          (await owner.call("DELETE", `/tenantMembers/api/${l.id}`, undefined, {
            "x-tenant-id": owner.tenant,
          })).status,
          200,
        );
        assertEquals((await tm.call("GET", "/servers/api")).status, 403);
      });

      await t.step("taking access back", async () => {
        const detail = await owner.call(
          "GET",
          `/access/api/members/${m.id}`,
          undefined,
          {
            "x-tenant-id": owner.tenant,
          },
        );
        assertEquals(detail.json.access.length, 3);
        for (const g of detail.json.access) {
          assertEquals(
            (await owner.call(
              "DELETE",
              `/access/api/grants/${g._id}`,
              undefined,
              {
                "x-tenant-id": owner.tenant,
              },
            )).status,
            200,
          );
        }
        assertEquals(ids(await m.call("GET", "/servers/api")), []);
        // Every change is a note on its request's audit entry (PLAN §35.4).
        await auditSettled();
        const changes = await db.collection("auditEvents").find({
          tenant,
          action: { $in: ["access.grantAccess", "access.revokeAccess"] },
          status: 200,
        }).toArray();
        assert(changes.length >= 8, String(changes.length));
        assert(
          changes.every((c) =>
            c.target.kind === "member" &&
            /^(Gave|Denied|Took back) /.test(c.detail)
          ),
          JSON.stringify(changes[0]),
        );
      });
    } finally {
      await Promise.all([
        ...[
          "servers",
          "serverGroups",
          "projectGroups",
          "projects",
          "variables",
          "accessGrants",
          "memberAccess",
          "auditEvents",
        ].map((name) => db.collection(name).deleteMany({ tenant })),
      ]);
      for (const s of [owner, plain, lead, team, denied]) await s.cleanup();
    }
  },
});
