import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { bodyAsJson, paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import {
  abandonLaunch,
  growMachineDisk,
  installWithSsm,
  keepRunning,
  launchConsole,
  launchMachine,
  launchProgress,
  linkMachine,
  listInstances,
  machineInfo,
  powerMachine,
  resizeMachine,
  setPowerSchedule,
  terminateMachine,
  unlinkMachine,
  usableConnections,
} from "@/lib/cloud/machines.ts";
import { $serverDefaults } from "@/schemas/infrastructure/cloud.ts";
import { $accessSchedule } from "@/schemas/security/access.ts";

/**
 * Cloud machines in a workspace (PLAN §33.4–§33.8): launch, link, power,
 * schedules and size. Who may do what is checked in the access hook and in
 * `lib/cloud/machines.ts` (the connection's owner, or a cloud operator).
 */
export default new Router("/api", function cloudMachines(router) {
  const $params = z.object({ id: $objectId });
  const $arch = z.enum(["amd64", "arm64"]);
  const $region = z.string().min(1).max(40).regex(/^[a-z0-9-]+$/);
  const $type = z.string().min(1).max(40).regex(/^[a-z0-9.-]+$/);
  const $instanceId = z.string().regex(/^i-[0-9a-f]{8,17}$/);
  const ok = () => Response.json({ ok: true });

  router.get("/connections", function connections() {
    const $return = z.array(z.object({
      _id: z.string(),
      name: z.string(),
      provider: z.enum(["aws"]),
      verified: z.boolean(),
      defaults: $serverDefaults,
      capabilities: z.record(z.string(), z.boolean()),
      launch: z.boolean().describe("The caller may add machines with it"),
    }));
    return {
      shape: () => ({ return: $return }),
      handler: async (req) => Response.json(await usableConnections(req)),
    };
  });

  router.post("/launch", function launch() {
    const $body = z.object({
      connection: $objectId,
      region: $region,
      instanceType: $type,
      arch: $arch,
      diskGb: z.number().int().min(10).max(16_384),
      name: z.string().min(1).max(60),
      direct: z.boolean().optional().describe(
        "Run apps on this machine itself, never partitions (PLAN §27.6)",
      ),
      subnetId: z.string().regex(/^subnet-[0-9a-f]+$/).optional(),
      securityGroupId: z.string().regex(/^sg-[0-9a-f]+$/).optional(),
      keyName: z.string().max(255).optional(),
      schedule: $accessSchedule.optional(),
    });
    return {
      shape: () => ({
        body: $body,
        return: z.object({ session: z.string() }),
      }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const session = await launchMachine(req, body);
        return Response.json({ session: session.toString() });
      },
    };
  });

  router.get("/launch/:id", function launchStatus() {
    const $return = z.object({
      status: z.enum(["installing", "registered", "online", "failed"]),
      steps: z.array(z.object({ at: z.string(), message: z.string() })),
      error: z.string().optional(),
      server: z.string().optional(),
      instanceId: z.string().optional(),
    });
    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        return Response.json(await launchProgress(req, id));
      },
    };
  });

  router.get("/launch/:id/console", function launchOutput() {
    return {
      shape: () => ({
        params: $params,
        return: z.object({ output: z.string() }),
      }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        return Response.json({ output: await launchConsole(req, id) });
      },
    };
  });

  router.del("/launch/:id", function abandon() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await abandonLaunch(req, id);
        return ok();
      },
    };
  });

  router.get("/servers/:id", function machine() {
    const $return = z.object({
      provider: z.enum(["aws"]),
      region: z.string(),
      instanceId: z.string(),
      instanceType: z.string(),
      arch: $arch,
      launchedByUs: z.boolean(),
      connection: z.object({ _id: z.string(), name: z.string() }).nullable(),
      state: z.enum([
        "pending",
        "running",
        "stopping",
        "stopped",
        "shutting-down",
        "terminated",
      ]).optional(),
      publicIp: z.string().optional(),
      monthlyUsd: z.number().optional(),
      schedule: $accessSchedule.optional(),
      keepUntil: z.string().optional(),
      expectedOff: z.enum(["stopped", "schedule"]).optional(),
      can: z.object({ power: z.boolean(), manage: z.boolean() }),
      capabilities: z.record(z.string(), z.boolean()),
      partitions: z.number(),
      rented: z.boolean(),
      warnings: z.array(z.string()).describe(
        "Projects with domains that run only here",
      ),
    });
    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        return Response.json(await machineInfo(req, id));
      },
    };
  });

  router.post("/servers/:id/power", function power() {
    const $body = z.object({
      action: z.enum(["start", "stop", "reboot"]),
      until: z.coerce.date().optional().describe(
        "Starting outside its schedule: keep it on until then (2 hours if left out)",
      ),
    });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { action, until } = $body.parse(await bodyAsJson(req));
        await powerMachine(req, id, action, until);
        return ok();
      },
    };
  });

  router.put("/servers/:id/keepRunning", function keepOn() {
    const $body = z.object({ until: z.coerce.date().nullable() });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { until } = $body.parse(await bodyAsJson(req));
        if (until && until.getTime() > Date.now() + 7 * 86_400_000) {
          throw Response.badRequest("Keep it running for a week at most");
        }
        await keepRunning(req, id, until);
        return ok();
      },
    };
  });

  router.put("/servers/:id/schedule", function powerSchedule() {
    const $body = z.object({ schedule: $accessSchedule.nullable() });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { schedule } = $body.parse(await bodyAsJson(req));
        await setPowerSchedule(req, id, schedule);
        return ok();
      },
    };
  });

  router.post("/servers/:id/resize", function resize() {
    const $body = z.object({ instanceType: $type });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { instanceType } = $body.parse(await bodyAsJson(req));
        await resizeMachine(req, id, instanceType);
        return ok();
      },
    };
  });

  router.post("/servers/:id/disk", function growDisk() {
    const $body = z.object({ gb: z.number().int().min(10).max(16_384) });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { gb } = $body.parse(await bodyAsJson(req));
        await growMachineDisk(req, id, gb);
        return ok();
      },
    };
  });

  router.post("/servers/:id/unlink", function unlink() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await unlinkMachine(req, id);
        return ok();
      },
    };
  });

  // Fresh 2FA first (hooks/security.ts).
  router.post("/servers/:id/terminate", function terminate() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await terminateMachine(req, id);
        return ok();
      },
    };
  });

  router.get("/instances", function instances() {
    const $query = z.object({ connection: $objectId, region: $region });
    const $return = z.array(z.object({
      id: z.string(),
      name: z.string().optional(),
      type: z.string(),
      state: z.string(),
      arch: $arch,
      publicIp: z.string().optional(),
      privateIp: z.string().optional(),
      launchedAt: z.string().optional(),
      managed: z.boolean(),
      linked: z.object({ _id: z.string(), name: z.string() }).optional(),
      match: z.object({ _id: z.string(), name: z.string() }).optional()
        .describe("A server at the same address"),
    }));
    return {
      shape: () => ({ query: $query, return: $return }),
      handler: async (req) => {
        const { connection, region } = $query.parse(queryAsJson(req));
        return Response.json(await listInstances(req, connection, region));
      },
    };
  });

  router.post("/link", function link() {
    const $body = z.object({
      connection: $objectId,
      region: $region,
      instanceId: $instanceId,
      server: $objectId,
    });
    return {
      shape: () => ({ body: $body }),
      handler: async (req) => {
        await linkMachine(req, $body.parse(await bodyAsJson(req)));
        return ok();
      },
    };
  });

  router.post("/installWithSsm", function installRemotely() {
    const $body = z.object({
      connection: $objectId,
      region: $region,
      instanceId: $instanceId,
      direct: z.boolean().optional(),
    });
    return {
      shape: () => ({
        body: $body,
        return: z.object({ session: z.string() }),
      }),
      handler: async (req) => {
        const session = await installWithSsm(
          req,
          $body.parse(await bodyAsJson(req)),
        );
        return Response.json({ session: session.toString() });
      },
    };
  });
}).group("Infrastructure");
