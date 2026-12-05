import { ObjectId } from "mongodb";
import { encodeBase64Url } from "@std/encoding/base64url";
import { Response } from "@/core/http/response.ts";
import { tenantModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenant.ts";
import { entitlements, keyring } from "@/lib/services.ts";
import { safetyLimit } from "@/lib/limits/safety.ts";
import { accessIn } from "@/lib/access/access.ts";
import { cloudProvider, type TConnection } from "@/lib/cloud/provider.ts";
import { quickCreateUrl, trustedPrincipal } from "@/lib/cloud/aws/template.ts";
import "@/lib/cloud/providers.ts";
import {
  cloudConnectionModel,
  type TServerDefaults,
} from "@/schemas/infrastructure/cloud.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";

/**
 * Cloud connections (PLAN §33.2, §33.3): a user's own, several of any
 * provider, usable in the workspaces they own whose plan includes cloud
 * machines; cloud operators use the ones shared with them (§33.8).
 */

/** Cloud operator flags on a shared connection (§33.8). */
export const POWER = 1, LAUNCH = 2;

/** What the user's owned workspaces' plans allow: the feature, and the most connections. */
export async function userCloudPlan(user: ObjectId) {
  const owned = await tenantModel.find({ createdBy: user }, {
    projection: { _id: 1 },
    limit: 20,
  }).toArray();
  const plans = await Promise.all(
    owned.map((t) => entitlements.resolve(t._id)),
  );
  const allowed = plans.filter((p) => p.features.cloudMachines);
  return {
    enabled: allowed.length > 0,
    connections: Math.min(
      Math.max(0, ...allowed.map((p) => p.limits.cloudConnections)),
      await safetyLimit("SAFETY_CLOUD_CONNECTIONS_PER_USER"),
    ),
  };
}

const NO_PLAN =
  "Your plan doesn't include cloud machines: upgrade a workspace you own to connect a cloud";

/** The workspace's plan includes cloud machines (§33.9). */
export async function assertCloudPlan(tenant: ObjectId) {
  const { features } = await entitlements.resolve(tenant);
  if (!features.cloudMachines) {
    throw Response.forbidden(
      "This workspace's plan doesn't include cloud machines",
    );
  }
}

/** Room for one more linked machine in the workspace (§33.9). */
export async function assertMachineSlot(tenant: ObjectId) {
  const { limits } = await entitlements.resolve(tenant);
  const linked = await serverModel.countDocuments(
    { tenant, cloud: { $exists: true } },
    { limit: limits.cloudMachines + 1 },
  );
  if (linked >= limits.cloudMachines) {
    throw Response.forbidden(
      `Your plan allows ${limits.cloudMachines} cloud machines in a workspace`,
    );
  }
}

const sealSecret = (user: ObjectId, id: ObjectId, secret: string) =>
  keyring.encrypt({ kind: "user", ref: user }, secret, `cloud:${id}`);

export async function createConnection(
  user: ObjectId,
  input: {
    name: string;
    provider: "aws";
    auth:
      | { mode: "role" }
      | {
        mode: "keys";
        accessKeyId: string;
        secretAccessKey: string;
        schedulerRoleArn?: string;
      };
  },
) {
  const plan = await userCloudPlan(user);
  if (!plan.enabled) throw Response.forbidden(NO_PLAN);
  const count = await cloudConnectionModel.countDocuments({ user }, {
    limit: plan.connections + 1,
  });
  if (count >= plan.connections) {
    throw Response.forbidden(
      `Your plan allows ${plan.connections} cloud connections`,
    );
  }
  if (input.auth.mode === "role" && !await trustedPrincipal()) {
    throw Response.badRequest(
      "This platform has no AWS identity for roles: connect with access keys",
    );
  }

  const _id = new ObjectId();
  const now = new Date();
  await cloudConnectionModel.insertOne({
    _id,
    user,
    name: input.name,
    provider: input.provider,
    auth: input.auth.mode === "role"
      ? {
        mode: "role",
        externalId: encodeBase64Url(
          crypto.getRandomValues(new Uint8Array(24)),
        ),
      }
      : {
        mode: "keys",
        accessKeyId: input.auth.accessKeyId,
        secretEnc: await sealSecret(user, _id, input.auth.secretAccessKey),
        ...(input.auth.schedulerRoleArn
          ? { schedulerRoleArn: input.auth.schedulerRoleArn }
          : {}),
      },
    features: {
      servers: {
        enabled: true,
        defaults: {
          arch: "amd64",
          diskGb: 40,
          ubuntu: "24.04",
          tags: {},
        },
      },
    },
    createdAt: now,
    updatedAt: now,
  });
  return _id;
}

/** The user's own connection, or 404 (ids don't leak). */
export async function ownConnection(user: ObjectId, id: ObjectId) {
  const doc = await cloudConnectionModel.findOne({ _id: id, user });
  if (!doc) throw Response.notFound("Cloud connection not found");
  return doc;
}

/** How to finish an AWS role connection (§33.3): the one-click link or the template's parameters. */
export async function roleSetup(c: TConnection) {
  if (c.auth.mode !== "role") return undefined;
  const principal = await trustedPrincipal();
  if (!principal) return undefined;
  const id = c._id.toHexString();
  return {
    externalId: c.auth.externalId,
    trustedPrincipal: principal,
    connectionId: id,
    quickCreateUrl: await quickCreateUrl(id, c.auth.externalId, principal),
  };
}

export async function updateConnection(
  user: ObjectId,
  id: ObjectId,
  input: {
    name?: string;
    roleArn?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    schedulerRoleArn?: string;
    servers?: { enabled?: boolean; defaults?: TServerDefaults };
  },
) {
  const doc = await ownConnection(user, id);
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name) $set.name = input.name;
  if (input.roleArn) {
    if (doc.auth.mode !== "role") {
      throw Response.badRequest("This connection signs in with access keys");
    }
    $set["auth.roleArn"] = input.roleArn;
  }
  if (input.accessKeyId || input.secretAccessKey || input.schedulerRoleArn) {
    if (doc.auth.mode !== "keys") {
      throw Response.badRequest("This connection signs in with a role");
    }
    if (input.accessKeyId) $set["auth.accessKeyId"] = input.accessKeyId;
    if (input.secretAccessKey) {
      $set["auth.secretEnc"] = await sealSecret(
        user,
        id,
        input.secretAccessKey,
      );
    }
    if (input.schedulerRoleArn) {
      $set["auth.schedulerRoleArn"] = input.schedulerRoleArn;
    }
  }
  const signIn = input.roleArn || input.accessKeyId || input.secretAccessKey;

  if (input.servers?.enabled !== undefined) {
    $set["features.servers.enabled"] = input.servers.enabled;
  }
  if (input.servers?.defaults) {
    $set["features.servers.defaults"] = input.servers.defaults;
  }
  await cloudConnectionModel.updateOne({ _id: id, user }, {
    $set,
    // A new sign-in is checked again before it's trusted.
    ...(signIn ? { $unset: { verifiedAt: "" } } : {}),
  });
  return signIn ? await verifyConnection(user, id) : undefined;
}

/** Signs in and records which account it reached, or why it couldn't. */
export async function verifyConnection(user: ObjectId, id: ObjectId) {
  const doc = await ownConnection(user, id);
  try {
    const { accountId } = await cloudProvider(doc.provider).verify(doc);
    await cloudConnectionModel.updateOne({ _id: id }, {
      $set: { accountId, verifiedAt: new Date() },
      $unset: { error: "" },
    });
    return { ok: true as const, accountId };
  } catch (error) {
    const message = error instanceof Response
      ? (await error.clone().json().catch(() => ({})))?.message ??
        await error.text()
      : String(error);
    await cloudConnectionModel.updateOne({ _id: id }, {
      $set: { error: message },
      $unset: { verifiedAt: "" },
    });
    return { ok: false as const, error: message };
  }
}

/**
 * Removes a connection. Its machines keep running and keep their agents;
 * with `removeSchedules`, their power schedules in the cloud go first,
 * while we can still reach the account.
 */
export async function deleteConnection(
  user: ObjectId,
  id: ObjectId,
  removeSchedules: boolean,
) {
  const doc = await ownConnection(user, id);
  if (removeSchedules) {
    const scheduled = await serverModel.find({
      "cloud.connection": id,
      "cloud.schedule": { $exists: true },
    }, { projection: { cloud: 1 }, limit: 500 }).toArray();
    for (const s of scheduled) {
      await cloudProvider(doc.provider).setPowerSchedule(
        doc,
        s.cloud!.region,
        s.cloud!.instanceId,
      ).catch(() => {});
    }
    await serverModel.updateMany({ "cloud.connection": id }, {
      $unset: { "cloud.schedule": "", "cloud.keepUntil": "" },
    });
  }
  await cloudConnectionModel.deleteOne({ _id: id, user });
}

/**
 * A connection used in this workspace (§33.8): the owner's own, or one shared
 * with a cloud operator with `need`. Its Servers feature must be on.
 */
export async function usableConnection(
  req: Request,
  id: ObjectId,
  need = POWER,
) {
  const access = await accessIn(req);
  const doc = await cloudConnectionModel.findOne({ _id: id });
  const mine = doc && access.owner && doc.user.equals(access.user);
  const shared = doc && !access.owner &&
    ((access.clouds.get(id.toHexString()) ?? 0) & need) === need;
  if (!doc || !(mine || shared)) {
    throw Response.notFound("Cloud connection not found");
  }
  if (!doc.features.servers.enabled) {
    throw Response.forbidden("This connection's Servers feature is off");
  }
  await assertCloudPlan(access.tenant);
  return { connection: doc, access };
}

/** For the size and region pickers: the user's own connection, or one they may launch with here. */
export async function pickerConnection(
  req: Request,
  user: ObjectId,
  id: ObjectId,
) {
  const own = await cloudConnectionModel.findOne({ _id: id, user });
  if (own) return own;
  return (await usableConnection(req, id, LAUNCH)).connection;
}
