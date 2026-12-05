import { ObjectId, type WithId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { payments, rateLimiter } from "@/lib/services.ts";
import { safetyLimit } from "@/lib/limits/safety.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { accessIn, inSchedule, type TAccess } from "@/lib/access/access.ts";
import {
  bootstrapStatus,
  createJoinToken,
  installScript,
} from "@/lib/agents/bootstrap.ts";
import { assertCanAddServers } from "@/lib/agents/servers.ts";
import { assertRemovable, retireServer } from "@/lib/agents/retire.ts";
import { onServerDeleted } from "@/lib/pool/partitions.ts";
import {
  assertMachineSlot,
  LAUNCH,
  POWER,
  usableConnection,
} from "@/lib/cloud/connections.ts";
import { expectedOff } from "@/lib/cloud/power.ts";
import { tellCloudOwner } from "@/lib/cloud/notify.ts";
import {
  cloudProvider,
  type TArch,
  type TCloudInstance,
  type TConnection,
} from "@/lib/cloud/provider.ts";
import {
  cloudConnectionModel,
  type TServerCloud,
} from "@/schemas/infrastructure/cloud.ts";
import { serverModel, type TServer } from "@/schemas/infrastructure/server.ts";
import { bootstrapSessionModel } from "@/schemas/infrastructure/bootstrapSession.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import { domainModel } from "@/schemas/applications/domain.ts";
import type { TAccessSchedule } from "@/schemas/security/access.ts";

/**
 * Cloud machines in a workspace (PLAN §33.4–§33.7): launching, linking,
 * power, schedules, resizing and terminating. The owner acts on their own
 * connections; a cloud operator on those shared with them (§33.8), and
 * never on a connection's settings, schedules, size or life.
 */

type TLinked = WithId<TServer> & { cloud: TServerCloud };

/** Instance states, read lazily and briefly (§33.10): never on the agent path. */
const states = new BoundedCache<string, TCloudInstance | null>({
  maxEntries: 5_000,
  ttlMs: 20_000,
});
const stateKey = (c: TServerCloud) =>
  `${c.connection}:${c.region}:${c.instanceId}`;

/** Allowed regions and sizes bind cloud operators; the owner picks freely (§33.5). */
function assertAllowed(
  connection: TConnection,
  access: TAccess,
  region: string,
  type: string,
) {
  if (access.owner) return;
  const d = connection.features.servers.defaults;
  if (d.allowedRegions?.length && !d.allowedRegions.includes(region)) {
    throw Response.forbidden(`${region} isn't allowed on this connection`);
  }
  if (d.allowedTypes?.length && !d.allowedTypes.includes(type)) {
    throw Response.forbidden(`${type} isn't allowed on this connection`);
  }
}

export type TLaunchInput = {
  connection: ObjectId;
  region: string;
  instanceType: string;
  arch: TArch;
  diskGb: number;
  name: string;
  direct?: boolean;
  subnetId?: string;
  securityGroupId?: string;
  keyName?: string;
  schedule?: TAccessSchedule;
};

/** Add server → Cloud (§33.4): launch with a one-time join token in its user data. */
export async function launchMachine(req: Request, input: TLaunchInput) {
  const { connection, access } = await usableConnection(
    req,
    input.connection,
    LAUNCH,
  );
  const { tenant, user } = await withTenant(req);
  await assertCanAddServers(user);
  // A saved card first, as for every way of adding a server (PLAN §25.10, 4).
  await payments.requireCard(tenant._id);
  await assertMachineSlot(tenant._id);
  assertAllowed(connection, access, input.region, input.instanceType);
  const limit = await safetyLimit("SAFETY_CLOUD_LAUNCHES_PER_USER_PER_DAY");
  if (!await rateLimiter.hit(`cloudLaunch:${user._id}`, limit, 86_400)) {
    throw Response.forbidden(`At most ${limit} launches a day; try tomorrow`);
  }

  const d = connection.features.servers.defaults;
  const provider = cloudProvider(connection.provider);
  const cloud = {
    connection: connection._id,
    provider: connection.provider,
    region: input.region,
    instanceType: input.instanceType,
    arch: input.arch,
    launchedByUs: true,
    name: input.name,
    ...(input.schedule && provider.capabilities.powerSchedules
      ? { schedule: input.schedule }
      : {}),
  };
  const { session, token } = await createJoinToken({
    tenant: tenant._id,
    createdBy: user._id,
    host: input.region,
    port: 0,
    username: "",
    ...(input.direct ? { direct: true } : {}),
    cloud,
  });

  try {
    const { instanceId } = await provider.launch(connection, {
      region: input.region,
      type: input.instanceType,
      arch: input.arch,
      diskGb: input.diskGb,
      name: input.name,
      ubuntu: d.ubuntu,
      ...(d.imageId ? { imageId: d.imageId } : {}),
      ...(input.subnetId ? { subnetId: input.subnetId } : {}),
      ...(input.securityGroupId
        ? { securityGroupId: input.securityGroupId }
        : {}),
      ...(input.keyName ? { keyName: input.keyName } : {}),
      tags: { ...d.tags, "huruf-deploy:workspace": tenant._id.toHexString() },
      userData: await installScript(tenant._id, token),
    });
    await bootstrapSessionModel.updateOne({ _id: session }, {
      $set: { host: instanceId, "cloud.instanceId": instanceId },
      $push: {
        steps: {
          at: new Date(),
          message:
            `Launched ${instanceId} (${input.instanceType}) in ${input.region}`,
        },
      },
    });
    if (cloud.schedule) {
      await provider.setPowerSchedule(
        connection,
        input.region,
        instanceId,
        cloud.schedule,
      ).catch(() => {}); // The machine is up; the schedule can be saved again.
    }
    tellCloudOwner(
      req,
      connection,
      `Machine "${input.name}" (${input.instanceType}) launched in ${input.region} as ${instanceId}`,
    );
  } catch (error) {
    const message = error instanceof Response
      ? (await error.clone().json().catch(() => ({})))?.message ??
        await error.text()
      : String(error);
    await bootstrapSessionModel.updateOne({ _id: session }, {
      $set: { status: "failed", error: message },
    });
    throw error;
  }
  return session;
}

/** A launch or SSM install this caller started (or any, for the owner). */
async function ownSession(req: Request, id: ObjectId) {
  const access = await accessIn(req);
  const doc = await bootstrapSessionModel.findOne({
    _id: id,
    tenant: access.tenant,
    cloud: { $exists: true },
    ...(access.owner ? {} : { createdBy: access.user }),
  });
  if (!doc) throw Response.notFound("Unknown launch");
  return doc;
}

export async function launchProgress(req: Request, id: ObjectId) {
  const doc = await ownSession(req, id);
  return await bootstrapStatus(doc._id, doc.tenant);
}

/** What the machine printed while booting: why an agent didn't join. */
export async function launchConsole(req: Request, id: ObjectId) {
  const doc = await ownSession(req, id);
  if (!doc.cloud?.instanceId) return "";
  const { connection } = await usableConnection(req, doc.cloud.connection);
  return await cloudProvider(connection.provider).consoleOutput(
    connection,
    doc.cloud.region,
    doc.cloud.instanceId,
  );
}

/** A launch whose agent never joined: its machine goes (nothing else refers to it). */
export async function abandonLaunch(req: Request, id: ObjectId) {
  const doc = await ownSession(req, id);
  if (doc.server) {
    throw Response.badRequest(
      "The machine joined: terminate it from its server page",
    );
  }
  if (doc.cloud?.launchedByUs && doc.cloud.instanceId) {
    const { connection } = await usableConnection(req, doc.cloud.connection);
    const provider = cloudProvider(connection.provider);
    await provider.setPowerSchedule(
      connection,
      doc.cloud.region,
      doc.cloud.instanceId,
    ).catch(() => {});
    await provider.terminate(
      connection,
      doc.cloud.region,
      doc.cloud.instanceId,
    );
    tellCloudOwner(
      req,
      connection,
      `Machine ${doc.cloud.instanceId} terminated before it joined`,
    );
  }
  await bootstrapSessionModel.updateOne({ _id: doc._id }, {
    $set: { status: "failed", error: "Terminated before it joined" },
  });
}

/** A linked server of this workspace, its connection, and what the caller may do. */
async function linked(req: Request, server: ObjectId) {
  const access = await accessIn(req);
  const doc = await serverModel.findOne({
    _id: server,
    tenant: access.tenant,
    cloud: { $exists: true },
  }) as TLinked | null;
  if (!doc) throw Response.notFound("This server isn't a cloud machine");
  const connection = await cloudConnectionModel.findOne({
    _id: doc.cloud.connection,
  });
  const manage = !!connection && access.owner &&
    connection.user.equals(access.user);
  const power = manage ||
    (!!connection && !access.owner &&
      !!((access.clouds.get(String(connection._id)) ?? 0) & POWER));
  return { access, server: doc, connection, manage, power };
}

const needConnection = (connection: TConnection | null) => {
  if (!connection) {
    throw Response.badRequest(
      "Its cloud connection was removed: link it to another one",
    );
  }
  return connection;
};

const assertManage = (
  l: { manage: boolean; connection: TConnection | null },
) => {
  needConnection(l.connection);
  if (!l.manage) {
    throw Response.forbidden("Only the connection's owner can do that");
  }
  return l.connection!;
};

const assertPower = (l: { power: boolean; connection: TConnection | null }) => {
  needConnection(l.connection);
  if (!l.power) throw Response.forbidden("You can't power this machine");
  return l.connection!;
};

/** What the server page shows about its cloud machine (§33.6, §33.7). */
export async function machineInfo(req: Request, server: ObjectId) {
  const l = await linked(req, server);
  const { cloud } = l.server;
  const provider = cloudProvider(cloud.provider);

  let instance: TCloudInstance | null | undefined;
  let monthlyUsd: number | undefined;
  if (l.connection && l.power) {
    instance = states.get(stateKey(cloud));
    if (instance === undefined) {
      instance = (await provider.instances(l.connection, cloud.region, [
        cloud.instanceId,
      ]).catch(() => []))[0] ?? null;
      states.set(stateKey(cloud), instance);
    }
    const sizes = await provider.sizes(l.connection, cloud.region, cloud.arch)
      .catch(() => []);
    monthlyUsd = sizes.find((s) => s.type === cloud.instanceType)?.monthlyUsd;
  }

  const partitions = await serverModel.find({ "provider.host": server }, {
    projection: { "provider.kind": 1 },
  }).toArray();
  const rented = partitions.some((p) => p.provider?.kind === "rented") ||
    !!l.server.pool?.rent?.enabled;
  const off = expectedOff(cloud);

  return {
    provider: cloud.provider,
    region: cloud.region,
    instanceId: cloud.instanceId,
    instanceType: instance?.type ?? cloud.instanceType,
    arch: cloud.arch,
    launchedByUs: cloud.launchedByUs,
    connection: l.connection
      ? { _id: String(l.connection._id), name: l.connection.name }
      : null,
    ...(instance ? { state: instance.state } : {}),
    ...(instance?.publicIp ? { publicIp: instance.publicIp } : {}),
    ...(monthlyUsd !== undefined ? { monthlyUsd } : {}),
    ...(cloud.schedule ? { schedule: cloud.schedule } : {}),
    ...(cloud.keepUntil && cloud.keepUntil > new Date()
      ? { keepUntil: cloud.keepUntil.toISOString() }
      : {}),
    ...(off ? { expectedOff: off } : {}),
    can: { power: l.power, manage: l.manage },
    capabilities: provider.capabilities,
    partitions: partitions.length,
    rented,
    warnings: l.manage ? await scheduleWarnings(l.server._id) : [],
  };
}

/**
 * Projects whose every server is this machine or its partitions and that
 * have domains: their sites go down while it's off (§33.6).
 */
async function scheduleWarnings(machine: ObjectId) {
  const partitions = await serverModel.find({ "provider.host": machine }, {
    projection: { _id: 1 },
  }).toArray();
  const here = [machine, ...partitions.map((p) => p._id)];
  const projects = await projectModel.find({ placedOn: { $in: here } }, {
    projection: { name: 1, placedOn: 1 },
    limit: 200,
  }).toArray();
  const only = projects.filter((p) =>
    p.placedOn.every((s) => here.some((h) => h.equals(s)))
  );
  if (!only.length) return [];
  const withDomains = await domainModel.distinct("project", {
    project: { $in: only.map((p) => p._id) },
  });
  return only
    .filter((p) => withDomains.some((d) => d.equals(p._id)))
    .map((p) => p.name);
}

const forget = (cloud: TServerCloud) => states.delete(stateKey(cloud));

/** Start, stop or reboot (§33.7). Starting outside its schedule keeps it on until `until`. */
export async function powerMachine(
  req: Request,
  server: ObjectId,
  action: "start" | "stop" | "reboot",
  until?: Date,
) {
  const l = await linked(req, server);
  const connection = assertPower(l);
  const { cloud } = l.server;
  const provider = cloudProvider(cloud.provider);
  await provider.power(connection, cloud.region, cloud.instanceId, action);
  forget(cloud);
  // The owner's own starts and stops would be daily noise; a cloud operator's are told.
  if (!l.manage) {
    tellCloudOwner(
      req,
      connection,
      `"${l.server.name}" ${
        { start: "started", stop: "stopped", reboot: "rebooted" }[action]
      } by a cloud operator`,
    );
  }

  if (action === "stop") {
    await serverModel.updateOne({ _id: server }, {
      $set: { "cloud.poweredOff": new Date() },
      $unset: { "cloud.keepUntil": "" },
    });
    return;
  }
  const outside = cloud.schedule && !inSchedule(cloud.schedule, new Date());
  const keepUntil = outside
    ? until ?? new Date(Date.now() + 2 * 3_600_000)
    : undefined;
  await serverModel.updateOne({ _id: server }, {
    $unset: { "cloud.poweredOff": "" },
    ...(keepUntil ? { $set: { "cloud.keepUntil": keepUntil } } : {}),
  });
  if (keepUntil) {
    await provider.setPowerSchedule(
      connection,
      cloud.region,
      cloud.instanceId,
      cloud.schedule,
      keepUntil,
    );
  }
}

/** "Keep running until…" (§33.6); null ends it, and the schedule stops it as usual. */
export async function keepRunning(
  req: Request,
  server: ObjectId,
  until: Date | null,
) {
  const l = await linked(req, server);
  const connection = assertPower(l);
  const { cloud } = l.server;
  if (!cloud.schedule) {
    throw Response.badRequest("This machine has no power schedule");
  }
  await cloudProvider(cloud.provider).setPowerSchedule(
    connection,
    cloud.region,
    cloud.instanceId,
    cloud.schedule,
    until ?? undefined,
  );
  await serverModel.updateOne(
    { _id: server },
    until
      ? { $set: { "cloud.keepUntil": until } }
      : { $unset: { "cloud.keepUntil": "" } },
  );
  if (!l.manage) {
    tellCloudOwner(
      req,
      connection,
      until
        ? `"${l.server.name}" kept running until ${until.toUTCString()} by a cloud operator`
        : `"${l.server.name}" put back on its schedule by a cloud operator`,
    );
  }
}

/** Saves (or removes) the power schedule, in the cloud first (§33.6). */
export async function setPowerSchedule(
  req: Request,
  server: ObjectId,
  schedule: TAccessSchedule | null,
) {
  const l = await linked(req, server);
  const connection = assertManage(l);
  const { cloud } = l.server;
  const provider = cloudProvider(cloud.provider);
  if (!provider.capabilities.powerSchedules) {
    throw Response.badRequest("This cloud has no power schedules");
  }
  if (schedule) {
    const rented = await serverModel.countDocuments({
      "provider.host": server,
      "provider.kind": "rented",
    });
    if (rented || l.server.pool?.rent?.enabled) {
      throw Response.badRequest(
        "This machine is rented out (the market promises it stays on): it can't have a power schedule",
      );
    }
  }
  await provider.setPowerSchedule(
    connection,
    cloud.region,
    cloud.instanceId,
    schedule ?? undefined,
  );
  await serverModel.updateOne(
    { _id: server },
    schedule
      ? {
        $set: { "cloud.schedule": schedule },
        $unset: { "cloud.keepUntil": "" },
      }
      : { $unset: { "cloud.schedule": "", "cloud.keepUntil": "" } },
  );
  tellCloudOwner(
    req,
    connection,
    schedule
      ? `Power schedule of "${l.server.name}" saved (${schedule.timezone})`
      : `Power schedule of "${l.server.name}" removed: it runs all the time`,
  );
}

export async function resizeMachine(
  req: Request,
  server: ObjectId,
  type: string,
) {
  const l = await linked(req, server);
  const connection = assertManage(l);
  const { cloud } = l.server;
  await cloudProvider(cloud.provider).resize(
    connection,
    cloud.region,
    cloud.instanceId,
    type,
  );
  forget(cloud);
  await serverModel.updateOne({ _id: server }, {
    $set: { "cloud.instanceType": type },
    $unset: { "cloud.poweredOff": "" },
  });
  tellCloudOwner(
    req,
    connection,
    `"${l.server.name}" resized from ${cloud.instanceType} to ${type}`,
  );
}

export async function growMachineDisk(
  req: Request,
  server: ObjectId,
  gb: number,
) {
  const l = await linked(req, server);
  const connection = assertManage(l);
  const { cloud } = l.server;
  await cloudProvider(cloud.provider).growDisk(
    connection,
    cloud.region,
    cloud.instanceId,
    gb,
  );
  tellCloudOwner(
    req,
    connection,
    `Disk of "${l.server.name}" grown to ${gb} GB`,
  );
}

/** The server stays; its machine is no longer ours to manage, and its schedules go. */
export async function unlinkMachine(req: Request, server: ObjectId) {
  const l = await linked(req, server);
  if (l.connection) {
    if (!l.manage) {
      throw Response.forbidden("Only the connection's owner can do that");
    }
    if (l.server.cloud.schedule) {
      await cloudProvider(l.server.cloud.provider).setPowerSchedule(
        l.connection,
        l.server.cloud.region,
        l.server.cloud.instanceId,
      ).catch(() => {});
    }
  } else if (!l.access.owner) {
    throw Response.forbidden("Only the owner can do that");
  }
  await serverModel.updateOne({ _id: server }, { $unset: { cloud: "" } });
  if (l.connection) {
    tellCloudOwner(
      req,
      l.connection,
      `"${l.server.name}" unlinked from ${l.server.cloud.instanceId}`,
    );
  }
}

/** The machine goes, and the server with it (§33.7): fresh 2FA is checked by the security hook. */
export async function terminateMachine(req: Request, server: ObjectId) {
  const l = await linked(req, server);
  const connection = assertManage(l);
  const { cloud } = l.server;
  const tenant = l.access.tenant;
  await assertRemovable(server, tenant);
  const provider = cloudProvider(cloud.provider);
  await provider.setPowerSchedule(connection, cloud.region, cloud.instanceId)
    .catch(() => {});
  await provider.terminate(connection, cloud.region, cloud.instanceId);
  forget(cloud);
  await onServerDeleted(server, tenant);
  await retireServer(tenant, server);
  tellCloudOwner(
    req,
    connection,
    `"${l.server.name}" (${cloud.instanceId}) terminated`,
  );
}

/**
 * Import (§33.7): the connection's machines in a region, each with the
 * server it's linked to, or the server that looks like it (same address).
 */
export async function listInstances(
  req: Request,
  connectionId: ObjectId,
  region: string,
) {
  const { connection, access } = await usableConnection(req, connectionId);
  if (!access.owner) {
    throw Response.forbidden("Only the connection's owner can do that");
  }
  const instances = await cloudProvider(connection.provider).instances(
    connection,
    region,
  );
  const servers = await serverModel.find({
    tenant: access.tenant,
    "provider.kind": { $in: ["machine", "direct"] },
  }, {
    projection: {
      name: 1,
      cloud: 1,
      "inventory.publicIp": 1,
      "inventory.privateIp": 1,
    },
    limit: 5_000,
  }).toArray();
  return instances.map((i) => {
    const linkedTo = servers.find((s) => s.cloud?.instanceId === i.id);
    const match = !linkedTo
      ? servers.find((s) =>
        !s.cloud &&
        ((i.publicIp && s.inventory?.publicIp === i.publicIp) ||
          (i.privateIp && s.inventory?.privateIp === i.privateIp))
      )
      : undefined;
    return {
      ...i,
      launchedAt: i.launchedAt?.toISOString(),
      ...(linkedTo
        ? { linked: { _id: String(linkedTo._id), name: linkedTo.name } }
        : {}),
      ...(match ? { match: { _id: String(match._id), name: match.name } } : {}),
    };
  });
}

/** Links a server to its machine (§33.7) and tags the machine as ours. */
export async function linkMachine(
  req: Request,
  input: {
    connection: ObjectId;
    region: string;
    instanceId: string;
    server: ObjectId;
  },
) {
  const { connection, access } = await usableConnection(
    req,
    input.connection,
  );
  if (!access.owner) {
    throw Response.forbidden("Only the connection's owner can do that");
  }
  const server = await serverModel.findOne({
    _id: input.server,
    tenant: access.tenant,
  }, { projection: { provider: 1, cloud: 1 } });
  if (!server) throw Response.notFound("Server not found");
  if (!["machine", "direct"].includes(server.provider?.kind ?? "machine")) {
    throw Response.badRequest("Only machines link to a cloud machine");
  }
  if (server.cloud) throw Response.badRequest("This server is linked already");
  if (
    await serverModel.countDocuments({ "cloud.instanceId": input.instanceId })
  ) throw Response.badRequest("That machine is linked to a server already");
  await assertMachineSlot(access.tenant);

  const provider = cloudProvider(connection.provider);
  const [instance] = await provider.instances(connection, input.region, [
    input.instanceId,
  ]);
  if (!instance) throw Response.notFound("The machine isn't in that region");
  await provider.adopt(connection, input.region, input.instanceId, {
    "huruf-deploy:workspace": access.tenant.toHexString(),
    "huruf-deploy:server": input.server.toHexString(),
  });
  await serverModel.updateOne({ _id: input.server }, {
    $set: {
      cloud: {
        connection: connection._id,
        provider: connection.provider,
        region: input.region,
        instanceId: instance.id,
        instanceType: instance.type,
        arch: instance.arch,
        launchedByUs: false,
      },
    },
  });
  tellCloudOwner(
    req,
    connection,
    `Machine ${instance.id} linked to a server and tagged as managed by Huruf Deploy`,
  );
}

/** An existing machine without our agent (§33.7): installs it through SSM, joined and linked. */
export async function installWithSsm(
  req: Request,
  input: {
    connection: ObjectId;
    region: string;
    instanceId: string;
    direct?: boolean;
  },
) {
  const { connection, access } = await usableConnection(
    req,
    input.connection,
  );
  if (!access.owner) {
    throw Response.forbidden("Only the connection's owner can do that");
  }
  const provider = cloudProvider(connection.provider);
  if (!provider.capabilities.remoteInstall) {
    throw Response.badRequest("This cloud can't install the agent remotely");
  }
  const { tenant, user } = await withTenant(req);
  await assertCanAddServers(user);
  await payments.requireCard(tenant._id);
  await assertMachineSlot(tenant._id);
  if (
    await serverModel.countDocuments({ "cloud.instanceId": input.instanceId })
  ) throw Response.badRequest("That machine is linked to a server already");

  const [instance] = await provider.instances(connection, input.region, [
    input.instanceId,
  ]);
  if (!instance) throw Response.notFound("The machine isn't in that region");
  // Tagged first: the role may send commands only to machines tagged as ours.
  await provider.adopt(connection, input.region, instance.id, {
    "huruf-deploy:workspace": tenant._id.toHexString(),
  });
  const { session, token } = await createJoinToken({
    tenant: tenant._id,
    createdBy: user._id,
    host: instance.id,
    port: 0,
    username: "",
    ...(input.direct ? { direct: true } : {}),
    cloud: {
      connection: connection._id,
      provider: connection.provider,
      region: input.region,
      instanceId: instance.id,
      instanceType: instance.type,
      arch: instance.arch,
      launchedByUs: false,
      ...(instance.name ? { name: instance.name } : {}),
    },
  });
  try {
    await provider.remoteInstall(
      connection,
      input.region,
      instance.id,
      await installScript(tenant._id, token),
    );
  } catch (error) {
    await bootstrapSessionModel.updateOne({ _id: session }, {
      $set: { status: "failed", error: "SSM couldn't start the installer" },
    });
    throw error;
  }
  await bootstrapSessionModel.updateOne({ _id: session }, {
    $push: {
      steps: { at: new Date(), message: "Installer started through SSM" },
    },
  });
  tellCloudOwner(
    req,
    connection,
    `The agent is being installed on ${instance.id} through SSM`,
  );
  return session;
}

/** Connections usable here (§33.8): the owner's own, or those shared with a cloud operator. */
export async function usableConnections(req: Request) {
  const access = await accessIn(req);
  const filter = access.owner ? { user: access.user } : {
    _id: {
      $in: [...access.clouds.keys()].map((id) => new ObjectId(id)),
    },
  };
  const docs = await cloudConnectionModel.find({
    ...filter,
    "features.servers.enabled": true,
  }, { sort: { name: 1 }, limit: 100 }).toArray();
  return docs.map((c) => ({
    _id: String(c._id),
    name: c.name,
    provider: c.provider,
    verified: !!c.verifiedAt,
    defaults: c.features.servers.defaults,
    capabilities: cloudProvider(c.provider).capabilities,
    launch: access.owner ||
      !!((access.clouds.get(String(c._id)) ?? 0) & LAUNCH),
  }));
}
