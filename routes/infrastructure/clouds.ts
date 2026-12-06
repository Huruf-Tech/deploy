import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { bodyAsJson, paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import {
  createConnection,
  deleteConnection,
  ownConnection,
  pickerConnection,
  roleSetup,
  updateConnection,
  userCloudPlan,
  verifyConnection,
} from "@/lib/cloud/connections.ts";
import { cloudProvider } from "@/lib/cloud/provider.ts";
import { tellCloudOwner } from "@/lib/cloud/notify.ts";
import { AWS_TEMPLATE, trustedPrincipal } from "@/lib/cloud/aws/template.ts";
import {
  $cloudProvider,
  $roleArn,
  $serverDefaults,
  cloudConnectionModel,
  type TCloudConnection,
} from "@/schemas/infrastructure/cloud.ts";
import type { WithId } from "mongodb";

/**
 * A user's cloud connections (PLAN §33.2, §33.5): theirs, not a workspace's,
 * so this router needs no workspace. Each has its Connection (sign-in) and
 * one section per feature (Servers), kept apart.
 */
export default new Router("/api", function clouds(router) {
  const $params = z.object({ id: $objectId });
  const me = async (req: Request) => (await withAuthSession(req)).user._id;

  const $view = z.object({
    _id: z.string(),
    name: z.string(),
    provider: $cloudProvider,
    auth: z.object({
      mode: z.enum(["role", "keys"]),
      roleArn: z.string().optional(),
      accessKeyId: z.string().optional(),
      schedulerRoleArn: z.string().optional(),
    }),
    accountId: z.string().optional(),
    verifiedAt: z.string().optional(),
    error: z.string().optional(),
    features: z.object({
      servers: z.object({
        enabled: z.boolean(),
        defaults: $serverDefaults,
      }),
    }),
    createdAt: z.string(),
  });
  // Never the secret key or the external ID (that one only in `setup`).
  const view = (c: WithId<TCloudConnection>) => ({
    _id: c._id,
    name: c.name,
    provider: c.provider,
    auth: c.auth.mode === "role"
      ? { mode: "role", ...(c.auth.roleArn ? { roleArn: c.auth.roleArn } : {}) }
      : {
        mode: "keys",
        accessKeyId: c.auth.accessKeyId,
        ...(c.auth.schedulerRoleArn
          ? { schedulerRoleArn: c.auth.schedulerRoleArn }
          : {}),
      },
    ...(c.accountId ? { accountId: c.accountId } : {}),
    ...(c.verifiedAt ? { verifiedAt: c.verifiedAt } : {}),
    ...(c.error ? { error: c.error } : {}),
    features: c.features,
    createdAt: c.createdAt,
  });

  router.get("/", function list() {
    return {
      shape: () => ({ return: z.array($view) }),
      handler: async (req) => {
        const docs = await cloudConnectionModel.find({ user: await me(req) }, {
          sort: { name: 1 },
          limit: 100,
        }).toArray();
        return Response.json(docs.map(view));
      },
    };
  });

  /** Whether the user's plans include cloud machines, and how many connections. */
  router.get("/plan", function plan() {
    const $return = z.object({
      enabled: z.boolean(),
      connections: z.number(),
      used: z.number(),
      roleAvailable: z.boolean().describe(
        "The platform has an AWS identity: connect with a role, not keys",
      ),
    });
    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const user = await me(req);
        const [plan, used, principal] = await Promise.all([
          userCloudPlan(user),
          cloudConnectionModel.countDocuments({ user }),
          trustedPrincipal(),
        ]);
        return Response.json({ ...plan, used, roleAvailable: !!principal });
      },
    };
  });

  /** The CloudFormation template (PLAN §33.3), to upload when there's no one-click link. */
  router.get("/aws/template", function awsTemplate() {
    return {
      shape: () => ({ return: z.string() }),
      handler: () =>
        Response.ok(AWS_TEMPLATE, {
          headers: {
            "content-type": "text/yaml; charset=utf-8",
            "content-disposition":
              'attachment; filename="huruf-deploy-aws.yaml"',
          },
        }),
    };
  });

  router.post("/", function create() {
    const $body = z.object({
      name: z.string().min(1).max(60),
      provider: $cloudProvider,
      auth: z.discriminatedUnion("mode", [
        z.object({ mode: z.literal("role") }),
        z.object({
          mode: z.literal("keys"),
          accessKeyId: z.string().min(16).max(128),
          secretAccessKey: z.string().min(16).max(256),
          schedulerRoleArn: $roleArn.optional(),
        }),
      ]),
    });
    return {
      shape: () => ({ body: $body, return: z.object({ _id: z.string() }) }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const user = await me(req);
        const _id = await createConnection(user, body);
        // Keys are checked at once; a role once its ARN is pasted back.
        if (body.auth.mode === "keys") await verifyConnection(user, _id);
        tellCloudOwner(
          req,
          await ownConnection(user, _id),
          `Cloud connection "${body.name}" added`,
        );
        return Response.json({ _id: _id.toString() });
      },
    };
  });

  router.get("/:id", function get() {
    const $return = $view.extend({
      setup: z.object({
        externalId: z.string(),
        trustedPrincipal: z.string(),
        connectionId: z.string(),
        quickCreateUrl: z.string().optional(),
      }).optional().describe("How to finish a role connection"),
    });
    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const doc = await ownConnection(await me(req), id);
        const setup = await roleSetup(doc);
        return Response.json({ ...view(doc), ...(setup ? { setup } : {}) });
      },
    };
  });

  router.patch("/:id", function update() {
    const $body = z.object({
      name: z.string().min(1).max(60).optional(),
      roleArn: $roleArn.optional(),
      accessKeyId: z.string().min(16).max(128).optional(),
      secretAccessKey: z.string().min(16).max(256).optional(),
      schedulerRoleArn: $roleArn.optional(),
      servers: z.object({
        enabled: z.boolean().optional(),
        defaults: $serverDefaults.optional(),
      }).optional(),
    });
    const $return = z.object({
      ok: z.boolean(),
      verified: z.boolean().optional(),
      error: z.string().optional(),
    });
    return {
      shape: () => ({ params: $params, body: $body, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));
        const user = await me(req);
        const checked = await updateConnection(user, id, body);
        const changed = [
          body.name && "its name",
          (body.roleArn || body.accessKeyId || body.secretAccessKey ||
            body.schedulerRoleArn) && "how it signs in",
          body.servers && "its Servers settings",
        ].filter(Boolean).join(", ");
        if (changed) {
          const doc = await ownConnection(user, id);
          tellCloudOwner(
            req,
            doc,
            `Cloud connection "${doc.name}": ${changed} changed`,
          );
        }
        return Response.json({
          ok: true,
          ...(checked
            ? {
              verified: checked.ok,
              ...(checked.ok ? {} : { error: checked.error }),
            }
            : {}),
        });
      },
    };
  });

  router.post("/:id/verify", function verify() {
    const $return = z.object({
      ok: z.boolean(),
      accountId: z.string().optional(),
      error: z.string().optional(),
    });
    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        return Response.json(await verifyConnection(await me(req), id));
      },
    };
  });

  router.del("/:id", function del() {
    const $query = z.object({
      removeSchedules: z.enum(["true", "false"]).optional(),
    });
    return {
      shape: () => ({ params: $params, query: $query }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { removeSchedules } = $query.parse(queryAsJson(req));
        const user = await me(req);
        const doc = await ownConnection(user, id);
        await deleteConnection(user, id, removeSchedules === "true");
        tellCloudOwner(req, doc, `Cloud connection "${doc.name}" removed`);
        return Response.json({ ok: true });
      },
    };
  });

  router.get("/:id/regions", function regions() {
    return {
      shape: () => ({ params: $params, return: z.array(z.string()) }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const c = await pickerConnection(req, await me(req), id);
        return Response.json(await cloudProvider(c.provider).regions(c));
      },
    };
  });

  router.get("/:id/sizes", function sizes() {
    const $query = z.object({
      region: z.string().min(1).max(40),
      arch: z.enum(["amd64", "arm64"]).default("amd64"),
    });
    const $return = z.array(z.object({
      type: z.string(),
      vcpu: z.number(),
      memMb: z.number(),
      arch: z.enum(["amd64", "arm64"]),
      monthlyUsd: z.number().optional(),
      previousGeneration: z.boolean().optional(),
      gpus: z.number().optional(),
    }));
    return {
      shape: () => ({ params: $params, query: $query, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { region, arch } = $query.parse(queryAsJson(req));
        const c = await pickerConnection(req, await me(req), id);
        return Response.json(
          await cloudProvider(c.provider).sizes(c, region, arch),
        );
      },
    };
  });

  router.get("/:id/options", function options() {
    const $query = z.object({ region: z.string().min(1).max(40) });
    const $return = z.object({
      subnets: z.array(z.object({
        id: z.string(),
        name: z.string().optional(),
        vpcId: z.string(),
        zone: z.string(),
      })),
      securityGroups: z.array(z.object({
        id: z.string(),
        name: z.string(),
        vpcId: z.string(),
      })),
      keyPairs: z.array(z.string()),
    });
    return {
      shape: () => ({ params: $params, query: $query, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { region } = $query.parse(queryAsJson(req));
        const c = await pickerConnection(req, await me(req), id);
        return Response.json(
          await cloudProvider(c.provider).options(c, region),
        );
      },
    };
  });
}).group("Infrastructure");
