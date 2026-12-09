import { profilesOf } from "@/lib/agents/profile.ts";
import { assertDnsNameFree } from "@/lib/agents/serverNames.ts";
import { refreshSpecs } from "@/lib/deploy/specs.ts";
import { clearAllBuildCaches } from "@/lib/deploy/deployments.ts";
import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { payments } from "@/lib/services.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { $objectId, createCRUD } from "@/core/utils/createCRUD.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import {
  acceptServer,
  rejectServer,
  releaseServer,
  serverLiveness,
} from "@/lib/agents/servers.ts";
import {
  commandOutcome,
  issueCommand,
  prepareHost,
} from "@/lib/agents/commands.ts";
import { $hostCleanupPayload } from "@/schemas/protocol/agent.ts";
import {
  createOwnPartition,
  onServerDeleted,
  partitionsOf,
  removeOwnPartition,
  resizeOwnPartition,
} from "@/lib/pool/partitions.ts";
import { assertRemovable } from "@/lib/agents/retire.ts";
import { latestAgent, requestAgentUpdate } from "@/lib/agents/updates.ts";
import { tenantOwner } from "@/lib/billing/owner.ts";
import { accessIn, onlyIds, serverIds } from "@/lib/access/access.ts";
import { rebootServer } from "@/lib/pool/pool.ts";
import { latestSysbox, queueSysboxUpdate } from "@/lib/pool/sysboxUpdate.ts";
import {
  agentEndpoints,
  bootstrapStatus,
  startBootstrap,
} from "@/lib/agents/bootstrap.ts";
import { isDuplicateKeyError } from "@/database.ts";
import {
  $dnsLabel,
  $server,
  $serverUpdate,
  serverGroupModel,
  serverModel,
} from "@/schemas/infrastructure/server.ts";

export default new Router("/api", function servers(router) {
  const $params = z.object({ id: $objectId });

  // Into a folder of the tenant's, or out of any (`group: null`).
  router.post("/moveToFolder", function moveToFolder() {
    const $body = z.object({
      servers: z.array($objectId).min(1).max(500),
      group: $objectId.nullable(),
    });
    const $return = z.object({ moved: z.number() });

    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const { servers, group } = $body.parse(await bodyAsJson(req));
        const { tenant } = await withTenant(req);
        if (
          group &&
          !await serverGroupModel.countDocuments({
            _id: group,
            tenant: tenant._id,
          })
        ) {
          throw Response.notFound("Folder not found");
        }
        const { modifiedCount } = await serverModel.updateMany(
          { _id: { $in: servers }, tenant: tenant._id },
          group ? { $set: { group } } : { $unset: { group: "" } },
        );
        return Response.json({ moved: modifiedCount });
      },
    };
  });

  // Every server drops its build cache and dangling images (PLAN §9.2).
  router.post("/clearCaches", function clearCaches() {
    const $return = z.object({ servers: z.number() });

    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant, user } = await withTenant(req);
        return Response.json({
          servers: await clearAllBuildCaches(tenant._id, user._id),
        });
      },
    };
  });

  createCRUD({
    router,
    schema: $server,
    updateSchema: $serverUpdate,
    model: serverModel,
  }, {
    // Servers are created by the agent's hello, never by a form.
    disable: { create: true },
    // The pairing code must only be read from the agent's own output; serving
    // it here would let a user accept a machine they cannot see.
    projection: {
      pairingCode: 0,
      "identity.signPublicKey": 0,
      "identity.boxPublicKey": 0,
    },
    // Members list and reach only the servers they see (PLAN §32.8).
    isolationFields: async (req) => ({
      tenant: (await withTenant(req)).tenant._id,
      ...onlyIds(serverIds(await accessIn(req))),
    }),
    hooks: {
      beforeDel: async ({ _id, session }, req) => {
        const tenant = (await tenantOwner(req, "remove servers")).tenant._id;
        await assertRemovable(_id, tenant);
        await onServerDeleted(_id, tenant);
        await releaseServer(_id, tenant, session);
      },
    },
  });

  // Its `.internal` name (PLAN §8.3): unique in the workspace; its spec has
  // the new names at once, the old ones stop answering.
  router.put("/:id/dnsName", function setDnsName() {
    const $params = z.object({ id: $objectId });
    const $body = z.object({ dnsName: $dnsLabel });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { dnsName } = $body.parse(await bodyAsJson(req));
        const tenant = (await withTenant(req)).tenant._id;
        await assertDnsNameFree(tenant, id, dnsName);
        const { matchedCount } = await serverModel.updateOne(
          { _id: id, tenant },
          { $set: { dnsName, updatedAt: new Date() } },
        ).catch((error) => {
          if (isDuplicateKeyError(error)) {
            throw Response.badRequest(`Another server has the name ${dnsName}`);
          }
          throw error;
        });
        if (!matchedCount) throw Response.notFound("Server not found");
        await refreshSpecs([id]);
        return Response.json({ ok: true });
      },
    };
  });

  // A machine's partitions (PLAN §27.2): the part of it Huruf Deploy gets.
  const $size = z.object({
    cpus: z.number().min(0.5).max(512),
    memMb: z.number().int().min(512),
    diskGb: z.number().int().min(5),
  });
  const $partitionParams = z.object({
    id: $objectId,
    name: z.string().regex(/^p[0-9a-f]{11}$/),
  });

  // What's measured of a server (PLAN §29): latency, uptime and, for a
  // machine, its rating, class and whether it can be rented whole.
  router.get("/:id/profile", function profile() {
    const $return = z.object({
      rttMs: z.number().optional().describe("Round trip to the control plane"),
      uptime30d: z.number().optional().describe("Percent, last 30 days"),
      uptime90d: z.number().optional().describe("Percent, last 90 days"),
      steal: z.number().optional().describe("CPU the hypervisor took, 0..1"),
      virtualization: z.string().optional(),
      rating: z.number().optional().describe("0..100, machines"),
      tier: z.enum(["Basic", "Standard", "Performance"]).optional(),
      disk: z.enum(["NVMe", "SSD", "HDD"]).optional(),
      benchmarkAt: z.string().optional(),
      hostCpu: z.number().optional().describe(
        "CPU used outside partitions, 0..1, machines",
      ),
      dedicated: z.boolean().optional().describe(
        "Can be rented whole: nothing else runs on it",
      ),
      notDedicated: z.string().optional().describe("Why it can't, if not"),
    });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        const server = await serverModel.findOne({
          _id: id,
          tenant: tenant._id,
        }, {
          projection: {
            provider: 1,
            pool: 1,
            resources: 1,
            inventory: 1,
            createdAt: 1,
          },
        });
        if (!server) throw Response.notFound("Server not found");
        const profiles = await profilesOf([server]);
        return Response.json(profiles.get(String(id)));
      },
    };
  });

  router.get("/:id/partitions", function partitions() {
    const $return = z.array(z.object({
      name: z.string(),
      size: z.object({
        cpus: z.number(),
        memMb: z.number(),
        diskGb: z.number(),
      }).optional().describe("Reported by the machine"),
      state: z.string().optional(),
      memUsed: z.number().optional(),
      diskUsed: z.number().optional(),
      server: z.object({ _id: z.string(), name: z.string() }).optional(),
      joining: z.boolean().describe("Its agent hasn't joined yet"),
      rented: z.object({ tenant: z.string(), plan: z.string() }).optional()
        .describe("A rental on the platform's machine (PLAN §28)"),
      creating: z.boolean().optional().describe(
        "The machine doesn't report it yet",
      ),
      error: z.string().optional().describe("Why creating it failed"),
      label: z.string().optional().describe("Its server's name to be"),
    }));

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        return Response.json(await partitionsOf(tenant._id, id));
      },
    };
  });

  router.post("/:id/partitions", function createPartition() {
    const $body = z.object({
      name: z.string().max(64).optional().describe("The server's name"),
      size: $size,
    });
    const $return = z.object({ name: z.string() });

    return {
      shape: () => ({ params: $params, body: $body, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await tenantOwner(req, "create partitions");
        return Response.json(
          await createOwnPartition({
            tenant: tenant._id,
            machine: id,
            user: user._id,
            label: body.name,
            size: body.size,
          }),
        );
      },
    };
  });

  router.patch("/:id/partitions/:name", function resizePartition() {
    const $body = z.object({ size: $size });

    return {
      shape: () => ({ params: $partitionParams, body: $body }),
      handler: async (req) => {
        const { id, name } = $partitionParams.parse(paramsAsJson(req));
        const { size } = $body.parse(await bodyAsJson(req));
        const { tenant } = await tenantOwner(req, "resize partitions");
        await resizeOwnPartition({
          tenant: tenant._id,
          machine: id,
          name,
          size,
        });
        return Response.json({ ok: true });
      },
    };
  });

  router.del("/:id/partitions/:name", function removePartition() {
    const $return = z.object({
      command: z.string().describe("The machine's partition.remove"),
    });

    return {
      shape: () => ({ params: $partitionParams, return: $return }),
      handler: async (req) => {
        const { id, name } = $partitionParams.parse(paramsAsJson(req));
        const { tenant } = await tenantOwner(req, "remove partitions");
        return Response.json(
          await removeOwnPartition({ tenant: tenant._id, machine: id, name }),
        );
      },
    };
  });

  // The published agent per architecture, to tell which servers can update.
  router.get("/agent/latest", function agentRelease() {
    const $return = z.object({
      sums: z.record(z.string(), z.string()).describe("arch -> SHA-256"),
    });

    return {
      shape: () => ({ return: $return }),
      handler: async () => {
        const { sums } = await latestAgent().catch(() => ({ sums: {} }));
        return Response.json({ sums });
      },
    };
  });

  // The agent replaces itself with the published binary, then host setup runs.
  router.post("/:id/updateAgent", function updateAgent() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await withTenant(req);
        await requestAgentUpdate({
          tenant: tenant._id,
          server: id,
          user: user._id,
        });
        return Response.json({ ok: true });
      },
    };
  });

  // The newest Sysbox release: what "Update Sysbox" installs (PLAN §37).
  router.get("/sysbox/release", function sysboxRelease() {
    return {
      shape: () => ({ return: z.object({ version: z.string() }) }),
      handler: async () => Response.json({ version: await latestSysbox() }),
    };
  });

  // When bug-fix releases may stop the machine's partitions (PLAN §37.4).
  router.patch("/:id/sysboxWindow", function setSysboxWindow() {
    const $body = z.object({
      day: z.number().int().min(0).max(6).describe("0 is Sunday"),
      minute: z.number().int().min(0).max(1_439).describe("From midnight"),
      timezone: z.string().max(64).refine(
        (tz) => {
          try {
            new Intl.DateTimeFormat("en", { timeZone: tz });
            return true;
          } catch {
            return false;
          }
        },
        "Unknown time zone",
      ),
    });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const window = $body.parse(await bodyAsJson(req));
        const { tenant } = await tenantOwner(req, "change update windows");
        const { matchedCount } = await serverModel.updateOne(
          { _id: id, tenant: tenant._id, "provider.kind": "machine" },
          { $set: { "pool.sysbox.window": window } },
        );
        if (!matchedCount) throw Response.notFound("Machine not found");
        return Response.json({ ok: true });
      },
    };
  });

  // A machine's partitions stop for a minute or two while Sysbox updates;
  // machines go one at a time (PLAN §37.3). The owner's call.
  router.post("/:id/updateSysbox", function updateSysbox() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await tenantOwner(req, "update Sysbox");
        await queueSysboxUpdate(tenant._id, [id], user._id);
        return Response.json({ ok: true });
      },
    };
  });

  // Every app on it stops for a minute or two: the owner's call.
  router.post("/:id/reboot", function reboot() {
    const $return = z.object({ command: z.string() });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await tenantOwner(req, "reboot servers");
        const { command } = await rebootServer(tenant._id, id, user._id);
        return Response.json({ command: command.toString() });
      },
    };
  });

  router.post("/:id/accept", function accept() {
    const $body = z.object({
      pairingCode: z.string().min(6).max(6),
      direct: z.boolean().optional().describe(
        "Run apps on this machine itself, never partitions (PLAN §27.6)",
      ),
    });

    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { pairingCode, direct } = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await tenantOwner(req, "accept servers");
        // A saved card first, Free included (PLAN §25.10, 4).
        await payments.requireCard(tenant._id);

        const accepted = await acceptServer({
          server: id,
          tenant: tenant._id,
          user,
          pairingCode,
          direct,
        });
        return Response.json({
          ok: true,
          server: accepted.server.toString(),
          name: accepted.name,
          superseded: accepted.superseded,
        });
      },
    };
  });

  router.post("/:id/reject", function reject() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await rejectServer(
          id,
          (await tenantOwner(req, "reject servers")).tenant._id,
        );
        return Response.json({ ok: true });
      },
    };
  });

  // Retries host setup (Docker, network, edge proxy); the agent's steps are idempotent.
  router.post("/:id/prepare", function prepare() {
    const $return = z.object({ command: z.string(), seq: z.number() });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await withTenant(req);
        const rented = await serverModel.countDocuments({
          _id: id,
          tenant: tenant._id,
          "provider.kind": "rented",
        }, { limit: 1 });
        if (rented) {
          throw Response.badRequest(
            "Huruf sets up rented servers: there's nothing to run",
          );
        }
        const { command, seq } = await prepareHost(id, tenant._id, user._id);
        return Response.json({ command: command.toString(), seq });
      },
    };
  });

  router.post("/:id/ping", function ping() {
    const $return = z.object({ command: z.string(), seq: z.number() });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await withTenant(req);
        const { command, seq } = await issueCommand({
          server: id,
          tenant: tenant._id,
          type: "ping",
          createdBy: user._id,
        });
        return Response.json({ command: command.toString(), seq });
      },
    };
  });

  // Remove server: the agent lists what uninstalling removes and keeps
  // (dryRun), or schedules the uninstall. Results come from `command`.
  router.post("/:id/cleanup", function cleanup() {
    const $body = $hostCleanupPayload;
    const $return = z.object({ command: z.string() });

    return {
      shape: () => ({ params: $params, body: $body, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const payload = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await withTenant(req);
        if (!payload.dryRun) await assertRemovable(id, tenant._id);
        const { command } = await issueCommand({
          server: id,
          tenant: tenant._id,
          type: "host.cleanup",
          payload,
          createdBy: user._id,
        });
        return Response.json({ command: command.toString() });
      },
    };
  });

  router.get("/:id/commands/:command", function command() {
    const $commandParams = z.object({ id: $objectId, command: $objectId });
    const $return = z.object({
      status: z.enum(["pending", "delivered", "done", "failed"]),
      result: z.record(z.string(), z.unknown()).optional(),
      error: z.string().optional(),
    });

    return {
      shape: () => ({ params: $commandParams, return: $return }),
      handler: async (req) => {
        const { id, command } = $commandParams.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        return Response.json(
          await commandOutcome({ tenant: tenant._id, server: id, command }),
        );
      },
    };
  });

  router.post("/bootstrap", function bootstrap() {
    const $body = z.object({
      host: z.string().min(1).max(253),
      port: z.number().int().min(1).max(65_535).default(22),
      username: z.string().min(1).max(64),
      password: z.string().max(1_000).optional(),
      privateKey: z.string().max(20_000).optional(),
      passphrase: z.string().max(1_000).optional(),
      direct: z.boolean().optional().describe(
        "Run apps on this machine itself, never partitions (PLAN §27.6)",
      ),
    }).refine((b) => !!b.password !== !!b.privateKey, {
      message: "Provide either a password or a private key",
    });
    const $return = z.object({ session: z.string() });

    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await tenantOwner(req, "add servers");
        // A saved card first, Free included (PLAN §25.10, 4).
        await payments.requireCard(tenant._id);

        const session = await startBootstrap({
          tenant: tenant._id,
          user,
          host: body.host.trim(),
          port: body.port,
          username: body.username,
          credentials: body.password
            ? { password: body.password }
            : { privateKey: body.privateKey!, passphrase: body.passphrase },
          direct: body.direct,
        });
        return Response.json({ session: session.toString() });
      },
    };
  });

  router.get("/bootstrap/:id", function bootstrapProgress() {
    const $return = z.object({
      status: z.enum(["installing", "registered", "online", "failed"]),
      steps: z.array(z.object({ at: z.string(), message: z.string() })),
      error: z.string().optional(),
      server: z.string().optional(),
    });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        return Response.json(
          await bootstrapStatus(id, (await withTenant(req)).tenant._id),
        );
      },
    };
  });

  router.get("/install/command", function installCommand() {
    const $return = z.object({ command: z.string() });

    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant } = await tenantOwner(req, "add servers");
        const { controlPlaneUrl, downloadBase } = await agentEndpoints();
        const args = [
          `--url ${controlPlaneUrl}`,
          `--tenant ${tenant._id.toHexString()}`,
          `--download-base ${downloadBase}`,
        ].join(" ");
        return Response.json({
          command:
            `curl -fsSL ${controlPlaneUrl}/agents/api/install.sh | sudo sh -s -- ${args}`,
        });
      },
    };
  });

  router.get("/live/status", function liveness() {
    const $return = z.array(z.object({
      server: z.string(),
      online: z.boolean(),
      lastSeenAt: z.string(),
      offlineSince: z.string().optional(),
      expectedOff: z.enum(["stopped", "schedule"]).optional().describe(
        "A cloud machine off on purpose (PLAN §33.6): not an outage",
      ),
    }));

    return {
      shape: () => ({ return: $return }),
      handler: async (req) =>
        Response.json(
          await serverLiveness((await withTenant(req)).tenant._id).then(
            async (rows) => {
              const ids = serverIds(await accessIn(req));
              return ids
                ? rows.filter((r) => ids.includes(String(r.server)))
                : rows;
            },
          ),
        ),
    };
  });
}).group("Infrastructure");
