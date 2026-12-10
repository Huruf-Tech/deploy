import { ObjectId } from "mongodb";
import { encodeBase32 } from "@std/encoding/base32";
import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import { encodeBase64Url } from "@std/encoding/base64url";
import { Response } from "@/core/http/response.ts";
import { readTextSetting } from "@/lib/core/settings.ts";
import { tunnelDomain } from "@/lib/domains/appDomain.ts";
import { attackMode } from "@/lib/security/attackMode.ts";
import { recordAudit } from "@/lib/audit/audit.ts";
import { entitlements, rateLimiter } from "@/lib/services.ts";
import { tenantModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenant.ts";
import { tenantMemberModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenantMember.ts";
import { memberAccessModel } from "@/schemas/security/access.ts";
import { memberGrants, openNow } from "@/lib/access/access.ts";
import {
  $tunnelName,
  sshKeyModel,
  type TTunnel,
  tunnelCodeModel,
  tunnelGatewayModel,
  tunnelModel,
} from "@/schemas/tunnels/tunnel.ts";

/**
 * Tunnels (PLAN §38): a member's local port, public at
 * `<name>.<TUNNEL_DOMAIN>` through the SSH gateway (`tunnels/`). The gateway
 * asks here before each tunnel opens, reports the open ones every 10 s and
 * closes what this says to; Traefik routes each open one to its port.
 */

/** A code unused this long is gone (§38.2). */
const CODE_TTL_MS = 10 * 60_000;
/** Not reported by the gateway this long: it's gone (the gateway restarted). */
const LOST_MS = 60_000;
/** The SSH port members connect to. */
export const sshPort = async () =>
  Number(await readTextSetting("TUNNEL_SSH_PORT", "2200")) || 2200;

const sha256 = async (text: string) =>
  encodeBase64(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );

/** `c` and 26 base32 characters (130 bits): never a name, which is at most 24. */
const newCode = () =>
  "c" + encodeBase32(crypto.getRandomValues(new Uint8Array(17))).slice(0, 26)
    .toLowerCase();
export const isCode = (user: string) => /^c[a-z2-7]{26}$/.test(user);

/** An unused name: two short words and digits, as `calm-river-42`. */
const WORDS = [
  "calm",
  "bold",
  "blue",
  "swift",
  "quiet",
  "bright",
  "river",
  "cedar",
  "stone",
  "falcon",
  "harbor",
  "meadow",
];
const randomName = () => {
  const [a, b, n] = crypto.getRandomValues(new Uint8Array(3));
  return `${WORDS[a % WORDS.length]}-${WORDS[b % WORDS.length]}-${n % 100}`;
};

/** Names a visitor might trust over ours. */
const RESERVED = new Set([
  "www",
  "api",
  "app",
  "admin",
  "login",
  "mail",
  "deploy",
  "huruf",
  "secure",
  "account",
  "support",
]);

function checkName(name: string) {
  const parsed = $tunnelName.safeParse(name);
  if (!parsed.success) {
    throw Response.badRequest(
      "A tunnel's name is up to 24 lowercase letters, digits and dashes",
    );
  }
  if (RESERVED.has(name)) {
    throw Response.badRequest(`"${name}" is reserved: choose another name`);
  }
  return name;
}

/** The workspace's plan includes tunnels (§38.4), and how many each may open. */
export async function tunnelPlan(tenant: ObjectId) {
  const { features, limits } = await entitlements.resolve(tenant);
  return { included: !!features.tunnels, perMember: limits.tunnelsPerMember };
}

/**
 * Why this person may not open tunnels here now; "" when they may. The owner
 * may; a member when allowed to and within working hours (theirs and their
 * lead's, §32.5). Losing it closes theirs at the gateway's next report.
 */
export async function tunnelRefusal(
  tenant: ObjectId,
  user: ObjectId,
): Promise<string> {
  if (!(await tunnelPlan(tenant)).included) {
    return "The workspace's plan doesn't include tunnels";
  }
  const doc = await tenantModel.findOne({ _id: tenant }, {
    projection: { createdBy: 1 },
  });
  if (!doc) return NOT_ALLOWED;
  if (doc.createdBy.equals(user)) return "";
  const member = await tenantMemberModel.findOne({ tenant, user }, {
    projection: { user: 1, role: 1, createdBy: 1 },
  });
  if (!member) return NOT_ALLOWED;
  const [allowed, grants] = await Promise.all([
    memberAccessModel.countDocuments({ _id: member._id, tunnels: true }, {
      limit: 1,
    }),
    memberGrants(tenant, member),
  ]);
  if (!allowed || !grants) return NOT_ALLOWED;
  return openNow(grants.schedules) ? "" : "Outside working hours";
}
const NOT_ALLOWED = "Not allowed to open tunnels";

export const mayOpenTunnels = async (tenant: ObjectId, user: ObjectId) =>
  !await tunnelRefusal(tenant, user);

/** A lead the owner lets allow their team to open tunnels, and who may themselves. */
export async function mayAllowTeamTunnels(tenant: ObjectId, user: ObjectId) {
  const lead = await tenantMemberModel.findOne({ tenant, user, role: "lead" }, {
    projection: { _id: 1 },
  });
  return !!lead &&
    !!await memberAccessModel.countDocuments({
      _id: lead._id,
      teamTunnels: true,
    }, { limit: 1 }) &&
    await mayOpenTunnels(tenant, user);
}

async function assertMay(tenant: ObjectId, user: ObjectId) {
  if ((await attackMode()).on) {
    throw Response.forbidden("Tunnels are off while attack mode is on");
  }
  if (!await tunnelDomain()) {
    throw Response.badRequest(
      "Tunnels aren't set up yet: the platform admin sets APP_DOMAIN or TUNNEL_DOMAIN",
    );
  }
  if (!(await tunnelPlan(tenant)).included) {
    throw Response.forbidden(
      "This workspace's plan doesn't include tunnels: upgrade it on the Billing page",
    );
  }
  const refusal = await tunnelRefusal(tenant, user);
  if (refusal === "Outside working hours") {
    throw Response.forbidden("Tunnels open within your working hours only");
  }
  if (refusal) {
    throw Response.forbidden(
      "You may not open tunnels here: ask the workspace owner",
    );
  }
}

/** Generates a visitor password; only its SHA-1 is kept (Traefik's format). */
async function newPassword(chosen?: string) {
  const password = chosen ||
    encodeBase64Url(crypto.getRandomValues(new Uint8Array(12)));
  const sha1 = encodeBase64(
    await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password)),
  );
  return { password, basicAuth: { username: "visitor", sha1 } };
}

/**
 * "New tunnel" (§38.2): a one-time code that carries the name and the
 * password, and the command to paste.
 */
export async function createCode(opts: {
  tenant: ObjectId;
  user: ObjectId;
  name?: string;
  port: number;
  password: boolean;
  /** The member's own visitor password; empty: one is generated. */
  visitorPassword?: string;
}) {
  await assertMay(opts.tenant, opts.user);
  // Codes are free to make, but not by the thousand (PLAN §38.3).
  if (!await rateLimiter.hit(`tunnelCode:${opts.user}`, 60, 3_600)) {
    throw Response.json(
      { message: "At most 60 tunnel commands an hour: try again later" },
      { status: 429 },
    );
  }
  const domain = await tunnelDomain();
  if (opts.name) {
    checkName(opts.name);
    await assertNameFree(opts.name, opts.user);
  }
  const code = newCode();
  const secret = opts.password || opts.visitorPassword
    ? await newPassword(opts.visitorPassword)
    : undefined;
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  await tunnelCodeModel.insertOne({
    _id: await sha256(code),
    tenant: opts.tenant,
    user: opts.user,
    ...(opts.name ? { name: opts.name } : {}),
    port: opts.port,
    ...(secret ? { basicAuth: secret.basicAuth } : {}),
    expiresAt,
  });
  return {
    code,
    command: await commandFor(code, opts.port, domain),
    ...(opts.name ? { url: `https://${opts.name}.${domain}` } : {}),
    ...(secret
      ? { login: { username: "visitor", password: secret.password } }
      : {}),
    expiresAt,
  };
}

/** The line to paste: trusts our gateway on first use, as the page shows its fingerprint. */
export async function commandFor(user: string, port: number, domain?: string) {
  const host = domain ?? await tunnelDomain();
  const ssh = await sshPort();
  return `ssh -p ${ssh} -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -R 80:localhost:${port} ${user}@${host}`;
}

/** Free: no open tunnel holds it, and no one else's closed one in the last day. */
async function assertNameFree(name: string, user: ObjectId) {
  const taken = await tunnelModel.findOne({
    name,
    $or: [
      { status: "open" },
      {
        user: { $ne: user },
        closedAt: { $gt: new Date(Date.now() - 24 * 3_600_000) },
      },
    ],
  }, { projection: { user: 1, status: 1 } });
  if (taken) throw Response.badRequest(`"${name}" is taken: choose another`);
}

const audit = (
  tunnel: Pick<TTunnel, "tenant" | "user" | "name"> & { _id: ObjectId },
  action: string,
  detail: string,
  status = 200,
) =>
  recordAudit({
    tenant: tunnel.tenant,
    user: tunnel.user,
    via: { kind: "ssh" },
    action,
    target: { kind: "tunnel", id: tunnel._id, name: tunnel.name },
    detail: detail.slice(0, 200),
    status,
  }).catch(() => {});

/**
 * The gateway, before a tunnel opens (§38.6): by a code (once) or a
 * registered key. Refusals are messages the member reads in their terminal.
 */
export async function openTunnel(opts: {
  code?: string;
  key?: string;
  name?: string;
  port: number;
  remote?: string;
}) {
  const now = new Date();
  // Guessing codes is hopeless (130 bits), but each try costs a lookup:
  // an address gets 30 tries every 10 minutes, as the gateway saw it.
  if (
    opts.remote &&
    !await rateLimiter.hit(`tunnelOpen:${opts.remote}`, 30, 600)
  ) {
    throw Response.forbidden(
      "Too many tunnel attempts from your address: wait 10 minutes",
    );
  }
  let tenant: ObjectId, user: ObjectId, name: string | undefined;
  let basicAuth: TTunnel["basicAuth"];
  let localPort: number | undefined;
  if (opts.code) {
    const code = await tunnelCodeModel.findOneAndUpdate(
      {
        _id: await sha256(opts.code),
        usedAt: { $exists: false },
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
    );
    if (!code) {
      throw Response.forbidden(
        "This code was used or expired: make a new one on the Tunnels page",
      );
    }
    ({ tenant, user, name, basicAuth } = code);
    localPort = code.port;
  } else if (opts.key) {
    const key = await sshKeyModel.findOne({ fingerprint: opts.key });
    if (!key) {
      throw Response.forbidden(
        "This SSH key isn't registered: add it on the Tunnels page, or use a code",
      );
    }
    ({ tenant, user } = key);
    name = opts.name && opts.name !== "tunnel"
      ? checkName(opts.name)
      : undefined;
  } else throw Response.badRequest("A code or a key is needed");

  await assertMay(tenant, user);
  const { perMember } = await tunnelPlan(tenant);
  const open = await tunnelModel.countDocuments({
    tenant,
    user,
    status: "open",
  });
  if (open >= perMember) {
    throw Response.forbidden(
      perMember
        ? `You have ${perMember} tunnels open, as many as the plan allows: close one first`
        : "This workspace's plan allows no tunnels",
    );
  }
  if (name) await assertNameFree(name, user);
  else {
    for (let i = 0; i < 5 && !name; i++) {
      const candidate = randomName();
      if (
        !await tunnelModel.countDocuments({ name: candidate }, { limit: 1 })
      ) {
        name = candidate;
      }
    }
    name ??= `t-${crypto.randomUUID().slice(0, 8)}`;
  }
  const domain = await tunnelDomain();
  const doc: TTunnel = {
    tenant,
    user,
    name,
    hostname: `${name}.${domain}`,
    port: opts.port,
    ...(localPort ? { localPort } : {}),
    status: "open",
    via: opts.code ? "code" : "key",
    ...(opts.key ? { keyFingerprint: opts.key } : {}),
    ...(basicAuth ? { basicAuth } : {}),
    ...(opts.remote ? { remote: opts.remote.slice(0, 64) } : {}),
    bytesIn: 0,
    bytesOut: 0,
    openedAt: now,
    lastSeenAt: now,
  };
  const { insertedId } = await tunnelModel.insertOne(doc).catch((e) => {
    // The unique index on open names: someone took it a moment ago.
    if (e?.code === 11000) throw Response.badRequest(`"${name}" is taken`);
    throw e;
  });
  await audit(
    { ...doc, _id: insertedId },
    "tunnels.open",
    `Opened https://${doc.hostname}${basicAuth ? " (password)" : ""}`,
  );
  return {
    id: String(insertedId),
    url: `https://${doc.hostname}`,
    ...(basicAuth ? { protected: true } : {}),
    ...(localPort ? { localPort } : {}),
  };
}

/**
 * Every 10 s from the gateway: what it still holds, with traffic. Answers
 * which to close: closed here, members no longer allowed, attack mode.
 */
export async function tunnelHeartbeat(
  reports: { id: string; bytesIn: number; bytesOut: number }[],
  hostKey?: string,
) {
  const now = new Date();
  // Its host key, for members to check on their first connect (§38.3).
  if (hostKey) {
    await tunnelGatewayModel.updateOne({ _id: "gateway" }, {
      $set: { hostKey: hostKey.slice(0, 120), seenAt: now },
    }, { upsert: true });
  }
  const ids = reports.filter((r) => ObjectId.isValid(r.id)).map((r) =>
    new ObjectId(r.id)
  );
  const docs = await tunnelModel.find({ _id: { $in: ids } }, {
    projection: { tenant: 1, user: 1, status: 1, name: 1 },
  }).toArray();
  const attack = (await attackMode()).on;
  // Why someone's tunnels must close now; "" when they may stay.
  const verdicts = new Map<string, string>();
  const verdict = async (tenant: ObjectId, user: ObjectId) => {
    if (attack) return "Attack mode is on";
    if (!(await tunnelPlan(tenant)).included) {
      return "The workspace's plan no longer includes tunnels";
    }
    const refusal = await tunnelRefusal(tenant, user);
    return refusal === NOT_ALLOWED
      ? "No longer allowed to open tunnels"
      : refusal;
  };
  const close: string[] = [];
  for (const id of ids) {
    const doc = docs.find((d) => d._id.equals(id));
    if (!doc || doc.status !== "open") {
      close.push(String(id));
      continue;
    }
    const who = `${doc.tenant}:${doc.user}`;
    if (!verdicts.has(who)) {
      verdicts.set(who, await verdict(doc.tenant, doc.user));
    }
    const why = verdicts.get(who);
    if (why) {
      close.push(String(id));
      await closeTunnelDoc(id, why);
    }
  }
  if (reports.length) {
    await tunnelModel.bulkWrite(
      reports.filter((r) => ObjectId.isValid(r.id))
        .map((r) => ({
          updateOne: {
            filter: { _id: new ObjectId(r.id), status: "open" },
            update: {
              $set: {
                lastSeenAt: now,
                bytesIn: Math.max(0, Math.floor(r.bytesIn)),
                bytesOut: Math.max(0, Math.floor(r.bytesOut)),
              },
            },
          },
        })),
    );
  }
  // Open here but not held by the gateway (it restarted): gone.
  await tunnelModel.updateMany({
    status: "open",
    _id: { $nin: ids },
    lastSeenAt: { $lt: new Date(now.getTime() - LOST_MS) },
  }, {
    $set: { status: "closed", closedAt: now, reason: "The gateway lost it" },
  });
  return { close };
}

async function closeTunnelDoc(id: ObjectId, reason: string, by?: ObjectId) {
  const doc = await tunnelModel.findOneAndUpdate(
    { _id: id, status: "open" },
    {
      $set: {
        status: "closed",
        closedAt: new Date(),
        reason,
        ...(by ? { closedBy: by } : {}),
      },
    },
    { projection: { tenant: 1, user: 1, name: 1 } },
  );
  if (doc) await audit(doc, "tunnels.close", reason);
  return !!doc;
}

/** The gateway: the member's connection ended. */
export async function tunnelEnded(
  report: { id: string; bytesIn: number; bytesOut: number },
) {
  if (!ObjectId.isValid(report.id)) return;
  const doc = await tunnelModel.findOneAndUpdate(
    { _id: new ObjectId(report.id), status: "open" },
    {
      $set: {
        status: "closed",
        closedAt: new Date(),
        bytesIn: Math.max(0, Math.floor(report.bytesIn)),
        bytesOut: Math.max(0, Math.floor(report.bytesOut)),
      },
    },
    { projection: { tenant: 1, user: 1, name: 1 } },
  );
  if (doc) await audit(doc, "tunnels.close", "Disconnected");
}

/** Traefik's routes for open tunnels (§38.3), into the ingress config. */
export async function tunnelRoutes(config: {
  routers: Record<string, unknown>;
  services: Record<string, unknown>;
  middlewares: Record<string, unknown>;
}) {
  if (!await tunnelDomain()) return;
  const gateway = await readTextSetting("TUNNEL_GATEWAY_HOST", "tunnels");
  const open = await tunnelModel.find({
    status: "open",
    lastSeenAt: { $gt: new Date(Date.now() - LOST_MS) },
  }, {
    projection: { hostname: 1, port: 1, basicAuth: 1 },
    limit: 5_000,
  }).toArray();
  for (const t of open) {
    const id = `t-${t._id}`;
    config.services[id] = {
      loadBalancer: {
        servers: [{ url: `http://${gateway}:${t.port}` }],
        passHostHeader: true,
      },
    };
    if (t.basicAuth) {
      config.middlewares[`${id}-auth`] = {
        basicAuth: {
          users: [`${t.basicAuth.username}:{SHA}${t.basicAuth.sha1}`],
          realm: t.hostname,
          removeHeader: true,
        },
      };
    }
    config.routers[id] = {
      rule: `Host(\`${t.hostname}\`)`,
      entryPoints: ["websecure"],
      service: id,
      ...(t.basicAuth ? { middlewares: [`${id}-auth`] } : {}),
      tls: {},
    };
  }
}

/**
 * Whose tunnels someone sees and closes: a lead their own and those of the
 * members they invited (as they manage their access, §32), a member their own.
 */
async function teamOf(tenant: ObjectId, user: ObjectId) {
  const me = await tenantMemberModel.findOne({ tenant, user }, {
    projection: { role: 1 },
  });
  if (me?.role !== "lead") return [user];
  const team = await tenantMemberModel.find(
    { tenant, createdBy: user, isOwner: { $ne: true } },
    { projection: { user: 1 }, limit: 1_000 },
  ).toArray();
  return [user, ...team.map((m) => m.user)];
}

/** The Tunnels page: the owner sees everyone's, a lead their team's, a member their own. */
export async function listTunnels(
  tenant: ObjectId,
  user: ObjectId,
  all: boolean,
) {
  const filter = {
    tenant,
    ...(all ? {} : { user: { $in: await teamOf(tenant, user) } }),
  };
  const [open, recent] = await Promise.all([
    tunnelModel.find({ ...filter, status: "open" }, {
      sort: { openedAt: -1 },
      limit: 200,
    }).toArray(),
    tunnelModel.find({ ...filter, status: "closed" }, {
      sort: { closedAt: -1 },
      limit: 20,
    }).toArray(),
  ]);
  return [...open, ...recent];
}

/** Close from the dashboard: the gateway drops it at its next report (≤ 10 s). */
export async function closeTunnel(
  tenant: ObjectId,
  user: ObjectId,
  id: ObjectId,
  owner: boolean,
) {
  const doc = await tunnelModel.findOne({ _id: id, tenant }, {
    projection: { user: 1 },
  });
  const allowed = owner ||
    (await teamOf(tenant, user)).some((u) => u.equals(doc?.user));
  if (!doc || !allowed) throw Response.notFound("Tunnel not found");
  await closeTunnelDoc(
    id,
    doc.user.equals(user)
      ? "Closed from the dashboard"
      : owner
      ? "Closed by the owner"
      : "Closed by their team lead",
    user,
  );
}

/** A password on, or off, for a member's open tunnel; the new password once. */
export async function setTunnelPassword(
  tenant: ObjectId,
  user: ObjectId,
  id: ObjectId,
  on: boolean,
  /** Their own; empty: one is generated. */
  chosen?: string,
) {
  const filter = { _id: id, tenant, user, status: "open" as const };
  if (!on) {
    const { matchedCount } = await tunnelModel.updateOne(filter, {
      $unset: { basicAuth: "" },
    });
    if (!matchedCount) throw Response.notFound("Tunnel not found");
    return {};
  }
  const secret = await newPassword(chosen);
  const { matchedCount } = await tunnelModel.updateOne(filter, {
    $set: { basicAuth: secret.basicAuth },
  });
  if (!matchedCount) throw Response.notFound("Tunnel not found");
  return { login: { username: "visitor", password: secret.password } };
}

/** `ssh-ed25519 AAAA… comment` → its key and `SHA256:…` fingerprint, or a 400. */
export async function parsePublicKey(text: string) {
  const [type, data] = text.trim().split(/\s+/);
  const TYPES = [
    "ssh-ed25519",
    "ecdsa-sha2-nistp256",
    "ecdsa-sha2-nistp384",
    "ecdsa-sha2-nistp521",
    "ssh-rsa",
    "sk-ssh-ed25519@openssh.com",
  ];
  let blob: Uint8Array;
  try {
    if (!TYPES.includes(type) || !data) throw new Error();
    blob = decodeBase64(data);
    // The blob starts with its own type, length-prefixed.
    const n = new DataView(blob.buffer, blob.byteOffset).getUint32(0);
    if (new TextDecoder().decode(blob.slice(4, 4 + n)) !== type) {
      throw new Error();
    }
  } catch {
    throw Response.badRequest(
      "That isn't an SSH public key: paste the line from your .pub file (ssh-ed25519 AAAA…)",
    );
  }
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(blob));
  return {
    publicKey: `${type} ${data}`,
    fingerprint: "SHA256:" + encodeBase64(digest).replace(/=+$/, ""),
  };
}

export async function addSshKey(opts: {
  tenant: ObjectId;
  user: ObjectId;
  name: string;
  publicKey: string;
}) {
  await assertMay(opts.tenant, opts.user);
  const key = await parsePublicKey(opts.publicKey);
  if (
    await sshKeyModel.countDocuments({ fingerprint: key.fingerprint }, {
      limit: 1,
    })
  ) {
    throw Response.badRequest(
      "This key is already added (here or in another workspace)",
    );
  }
  const { insertedId } = await sshKeyModel.insertOne({
    tenant: opts.tenant,
    user: opts.user,
    name: opts.name,
    ...key,
    createdAt: new Date(),
  });
  return { _id: String(insertedId), fingerprint: key.fingerprint };
}

/** Removing a key closes the tunnels it opened. */
export async function removeSshKey(
  tenant: ObjectId,
  user: ObjectId,
  id: ObjectId,
) {
  const key = await sshKeyModel.findOneAndDelete({ _id: id, tenant, user });
  if (!key) throw Response.notFound("Key not found");
  const open = await tunnelModel.find({
    status: "open",
    keyFingerprint: key.fingerprint,
  }, { projection: { _id: 1 } }).toArray();
  for (const t of open) {
    await closeTunnelDoc(t._id, "Its SSH key was removed", user);
  }
}

/** The gateway's host key fingerprint, as it last reported it (shown on the page). */
export const gatewayInfo = async () => {
  const doc = await tunnelGatewayModel.findOne({ _id: "gateway" });
  return {
    hostKey: doc?.hostKey,
    // No report for a minute: the gateway isn't running.
    up: !!doc && Date.now() - doc.seenAt.getTime() < LOST_MS,
  };
};
