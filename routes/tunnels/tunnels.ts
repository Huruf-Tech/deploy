import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { tunnelDomain } from "@/lib/domains/appDomain.ts";
import {
  addSshKey,
  closeTunnel,
  commandFor,
  createCode,
  gatewayInfo,
  listTunnels,
  mayAllowTeamTunnels,
  mayOpenTunnels,
  removeSshKey,
  setTunnelPassword,
  sshPort,
  tunnelPlan,
} from "@/lib/tunnels/tunnels.ts";
import { $tunnelName, sshKeyModel } from "@/schemas/tunnels/tunnel.ts";

/**
 * Tunnels (PLAN §38): members' local ports at public URLs. The owner sees
 * and closes everyone's; a member their own. Opening happens over SSH.
 */
export default new Router("/api", function tunnels(router) {
  const $params = z.object({ id: $objectId });
  const $login = z.object({ username: z.string(), password: z.string() });
  // Visitors type it in the browser's login prompt: no colon (basic auth).
  const $visitorPassword = z.string().min(8).max(100).regex(
    /^[^:\s]+$/,
    "At least 8 characters, no spaces or colons",
  );
  const who = async (req: Request) => {
    const ctx = await withTenant(req);
    return {
      tenant: ctx.tenant._id,
      user: ctx.user._id,
      owner: ctx.user._id.equals(ctx.owner._id),
    };
  };

  // What the page needs before anything: on or off, may I, the host key.
  router.get("/info", function info() {
    const $return = z.object({
      domain: z.string(),
      sshPort: z.number(),
      may: z.boolean(),
      allowTeam: z.boolean().describe(
        "A lead who may allow the members they invited to open tunnels",
      ),
      plan: z.boolean().describe("The workspace's plan includes tunnels"),
      limit: z.number(),
      gateway: z.object({
        up: z.boolean(),
        hostKey: z.string().optional(),
      }),
      keyCommand: z.string().optional().describe(
        "The command once a key is added",
      ),
    });
    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant, user } = await who(req);
        const domain = await tunnelDomain();
        const [may, allowTeam, gateway, hasKey, plan] = await Promise.all([
          mayOpenTunnels(tenant, user),
          mayAllowTeamTunnels(tenant, user),
          gatewayInfo(),
          sshKeyModel.countDocuments({ tenant, user }, { limit: 1 }),
          tunnelPlan(tenant),
        ]);
        return Response.json({
          domain,
          sshPort: await sshPort(),
          may,
          allowTeam,
          plan: plan.included,
          limit: plan.perMember,
          gateway,
          ...(domain && hasKey
            ? { keyCommand: await commandFor("<name>", 3000, domain) }
            : {}),
        });
      },
    };
  });

  router.get("/", function list() {
    const $return = z.array(z.object({
      _id: z.string(),
      name: z.string(),
      url: z.string(),
      status: z.enum(["open", "closed"]),
      user: z.string(),
      userName: z.string(),
      mine: z.boolean(),
      via: z.enum(["code", "key"]),
      localPort: z.number().optional(),
      protected: z.boolean(),
      bytesIn: z.number(),
      bytesOut: z.number(),
      openedAt: z.string(),
      closedAt: z.string().optional(),
      reason: z.string().optional(),
    }));
    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant, user, owner } = await who(req);
        const rows = await listTunnels(tenant, user, owner);
        const people = await userModel.find(
          { _id: { $in: [...new Set(rows.map((r) => r.user))] } },
          { projection: { name: 1, email: 1 } },
        ).toArray() as { _id: typeof user; name?: string; email: string }[];
        return Response.json(rows.map((t) => {
          const p = people.find((x) => x._id.equals(t.user));
          return {
            _id: String(t._id),
            name: t.name,
            url: `https://${t.hostname}`,
            status: t.status,
            user: String(t.user),
            userName: p?.name || p?.email || "Member",
            mine: t.user.equals(user),
            via: t.via,
            ...(t.localPort ? { localPort: t.localPort } : {}),
            protected: !!t.basicAuth,
            bytesIn: t.bytesIn,
            bytesOut: t.bytesOut,
            openedAt: t.openedAt.toISOString(),
            ...(t.closedAt ? { closedAt: t.closedAt.toISOString() } : {}),
            ...(t.reason ? { reason: t.reason } : {}),
          };
        }));
      },
    };
  });

  // "New tunnel": a one-time code and the command to paste (§38.2).
  router.post("/code", function createTunnelCode() {
    const $body = z.object({
      name: $tunnelName.optional(),
      port: z.number().int().min(1).max(65_535).default(3000),
      password: z.boolean().default(false),
      visitorPassword: $visitorPassword.optional(),
    });
    const $return = z.object({
      code: z.string(),
      command: z.string(),
      url: z.string().optional(),
      login: $login.optional(),
      expiresAt: z.string(),
    });
    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await who(req);
        const made = await createCode({ tenant, user, ...body });
        return Response.json({
          ...made,
          expiresAt: made.expiresAt.toISOString(),
        });
      },
    };
  });

  router.post("/:id/close", function closeTunnelHandler() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user, owner } = await who(req);
        await closeTunnel(tenant, user, id, owner);
        return Response.json({ ok: true });
      },
    };
  });

  // A password for visitors, on or off; a new one is shown once.
  router.post("/:id/password", function setTunnelPasswordHandler() {
    const $body = z.object({
      on: z.boolean(),
      password: $visitorPassword.optional().describe(
        "Their own; without it one is generated",
      ),
    });
    return {
      shape: () => ({
        params: $params,
        body: $body,
        return: z.object({ login: $login.optional() }),
      }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { on, password } = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await who(req);
        return Response.json(
          await setTunnelPassword(tenant, user, id, on, password),
        );
      },
    };
  });

  // The caller's own SSH keys (§38.2), for tunnels without a code.
  router.get("/keys", function listKeys() {
    const $return = z.array(z.object({
      _id: z.string(),
      name: z.string(),
      fingerprint: z.string(),
      createdAt: z.string(),
    }));
    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant, user } = await who(req);
        const keys = await sshKeyModel.find({ tenant, user }, {
          sort: { createdAt: -1 },
          limit: 50,
        }).toArray();
        return Response.json(keys.map((k) => ({
          _id: String(k._id),
          name: k.name,
          fingerprint: k.fingerprint,
          createdAt: k.createdAt.toISOString(),
        })));
      },
    };
  });

  router.post("/keys", function addKey() {
    const $body = z.object({
      name: z.string().trim().min(1).max(60),
      publicKey: z.string().max(2_000),
    });
    return {
      shape: () => ({
        body: $body,
        return: z.object({ _id: z.string(), fingerprint: z.string() }),
      }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await who(req);
        return Response.json(await addSshKey({ tenant, user, ...body }));
      },
    };
  });

  router.del("/keys/:id", function removeKey() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await who(req);
        await removeSshKey(tenant, user, id);
        return Response.json({ ok: true });
      },
    };
  });
}).group("Applications");
