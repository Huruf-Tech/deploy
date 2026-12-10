import { ObjectId } from "mongodb";
import type { THook } from "@/core/http/hooks.ts";
import { paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { Response } from "@/core/http/response.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { hasShellUnlock, isCookieSession } from "@/lib/security/stepUp.ts";
import { requestJson } from "@/lib/core/requestJson.ts";
import {
  accessOf,
  assertProject,
  assertServer,
  DEPLOY,
  forgetAccess,
  P_DEPLOY,
  SECRETS,
  SEE,
  SHELL,
  type TAccess,
  USE,
  VIEW,
} from "@/lib/access/access.ts";
import { onOutsideSchedule, onProjectCreated } from "@/lib/access/grants.ts";
import { accessGrantModel } from "@/schemas/security/access.ts";
import { deploymentModel } from "@/schemas/applications/deployment.ts";
import { domainModel } from "@/schemas/applications/domain.ts";
import { streamSessionModel } from "@/schemas/infrastructure/stream.ts";
import { projectModel } from "@/schemas/applications/project.ts";

/**
 * Access per server and project (PLAN §32.8). The owner passes untouched. A
 * member's request in a protected area needs a rule below, so a new handler
 * without one is refused until someone decides what it needs (fail closed).
 * Working hours (§32.5) are checked here for every workspace request of a
 * member, API keys and OAuth tokens included.
 */

type TMember = Extract<TAccess, { owner: false }>;
type TCtx = {
  req: Request;
  access: TMember;
  name: string;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: () => Promise<Record<string, unknown>>;
};
/** allow: open to members; owner: the owner's alone; filtered: the handler narrows to what they see. */
type TRule = "allow" | "owner" | "filtered" | ((c: TCtx) => Promise<void>);

const id = (v: unknown) =>
  typeof v === "string" && /^[a-f0-9]{24}$/.test(v) ? v : undefined;

/** Needs flags on the server named by a param (`id`) or a body field. */
const server = (need: number, field?: string) => async (c: TCtx) => {
  const target = id(field ? (await c.body())[field] : c.params.id);
  if (!target) throw Response.notFound("Server not found");
  assertServer(c.access, target, need);
};
const project = (
  need: number,
  from?: (c: TCtx) => Promise<unknown>,
) =>
async (c: TCtx) => {
  const target = id(from ? await from(c) : c.params.id);
  if (!target) throw Response.notFound("Project not found");
  assertProject(c.access, target, need);
};
const ofDeployment = async (deployment: unknown) =>
  id(deployment) &&
  String(
    (await deploymentModel.findOne({ _id: new ObjectId(id(deployment)) }, {
      projection: { project: 1 },
    }))?.project,
  );
const ofDomain = async (c: TCtx) =>
  id(c.params.id) &&
  String(
    (await domainModel.findOne({
      _id: new ObjectId(c.params.id),
      tenant: c.access.tenant,
    }, { projection: { project: 1 } }))?.project,
  );

/** Every server listed in a body field needs `need` (placing a project). */
const allServers = (c: TCtx, servers: unknown, need: number) => {
  if (!Array.isArray(servers)) return;
  for (const s of servers) assertServer(c.access, String(s), need);
};

/** The project a container belongs to on a server, by the agent's naming (huruf-<workload>-<release>-<n>). */
async function projectOfContainer(
  tenant: ObjectId,
  server: string,
  name: string,
) {
  const projects = await projectModel.find({
    tenant,
    placedOn: new ObjectId(server),
  }, { projection: { slug: 1 } }).toArray();
  // ponytail: the longest slug that prefixes the name; a compose service named
  // like another project's slug could pick the wrong one. Fine while slugs differ.
  return projects
    .filter((p) =>
      new RegExp(`^huruf-${p.slug}(-[a-z0-9-]+)?-\\d+-\\d+$`).test(name)
    )
    .sort((a, b) => b.slug.length - a.slug.length)[0]?._id;
}

/** The stream kinds and what opening (or reading) one needs. */
async function streamRule(
  c: TCtx,
  kind: string,
  srv: string,
  params: Record<string, unknown>,
) {
  if (kind === "metrics" || kind === "capacity") {
    return assertServer(c.access, srv, SEE);
  }
  if (kind === "build") {
    return assertProject(
      c.access,
      String(await ofDeployment(params.deployment)),
      VIEW,
    );
  }
  if (kind === "logs" && typeof params.container === "string") {
    const owner = await projectOfContainer(
      c.access.tenant,
      srv,
      params.container,
    );
    // A project's logs come with the project; anything else on the server is a shell's.
    if (owner) return assertProject(c.access, owner, VIEW);
  }
  await needsSession(c, srv);
  assertServer(c.access, srv, SHELL);
}

/**
 * Shells and secrets from the dashboard (§32.6). A shell also opens for a
 * key or AI assistant whose person unlocked that server with a 2FA code (§34.10).
 */
async function needsSession(c: TCtx, shellOn?: string) {
  const session = await withAuthSession(c.req, true);
  if (session && isCookieSession(session)) return;
  if (session && shellOn && await hasShellUnlock(session, shellOn)) return;
  throw Response.forbidden(
    shellOn
      ? "Shells open from the dashboard, or for a key or app unlocked with a 2FA code"
      : "Secrets open from the dashboard only, not with API keys",
  );
}

const openStream = (kind: string): TRule => async (c) => {
  const body = await c.body();
  const srv = id(body.server);
  if (!srv) throw Response.notFound("Server not found");
  await streamRule(c, kind, srv, body);
};

/** An open stream is its opener's, and the access that opened it must still hold. */
const ownStream: TRule = async (c) => {
  const doc = id(c.params.id) && await streamSessionModel.findOne({
    _id: new ObjectId(c.params.id),
    tenant: c.access.tenant,
  }, { projection: { createdBy: 1, server: 1, kind: 1, params: 1 } });
  if (!doc || !doc.createdBy.equals(c.access.user)) {
    throw Response.notFound("Stream not found");
  }
  if (c.name === "close") return;
  const kind = doc.kind === "terminal" && !doc.params.container
    ? "host"
    : doc.kind;
  await streamRule(c, kind, String(doc.server), doc.params);
};

const VARIABLE_WRITES = new Set(["create", "importEnv", "update", "del"]);
const variables: TRule = async (c) => {
  if (c.name === "resolve") {
    throw Response.forbidden("Only the owner can do that");
  }
  const src = ["list", "del", "exportEnv"].includes(c.name)
    ? c.query
    : await c.body();
  const scope = src.scope;
  if (scope === "global") return; // their own
  const write = VARIABLE_WRITES.has(c.name);
  const secret = c.name === "reveal" || c.name === "exportEnv";
  if (scope === "tenant") {
    if (secret) throw Response.forbidden("Only the owner reads shared secrets");
    if (write && c.access.sharedVariables !== "edit") {
      throw Response.forbidden("You can't change the shared variables");
    }
    return;
  }
  const target = id(src.project);
  if (!target) throw Response.notFound("Project not found");
  if (secret) await needsSession(c);
  assertProject(
    c.access,
    target,
    secret ? SECRETS : write ? P_DEPLOY : VIEW,
  );
};

const RULES: Record<string, Record<string, TRule> | "owner"> = {
  servers: {
    get: "filtered",
    count: "filtered",
    liveness: "filtered",
    agentRelease: "allow",
    sysboxRelease: "allow",
    update: server(DEPLOY),
    setDnsName: server(DEPLOY),
    updateAgent: server(DEPLOY),
    prepare: server(DEPLOY),
    cleanup: server(DEPLOY),
    profile: server(SEE),
    partitions: server(SEE),
    ping: server(SEE),
    command: server(SEE),
    del: "owner",
    moveToFolder: "owner",
    clearCaches: "owner",
    createPartition: "owner",
    resizePartition: "owner",
    removePartition: "owner",
    reboot: "owner",
    updateSysbox: "owner",
    setSysboxWindow: "owner",
    accept: "owner",
    reject: "owner",
    bootstrap: "owner",
    bootstrapProgress: "owner",
    installCommand: "owner",
  },
  serverGroups: { get: "filtered", count: "filtered" },
  projectGroups: { get: "filtered", count: "filtered" },
  projects: {
    list: "filtered",
    placementInfo: "filtered",
    get: project(VIEW),
    releases: project(VIEW),
    reach: project(VIEW),
    deployments: project(VIEW),
    deployment: project(VIEW, (c) => ofDeployment(c.params.deployment)),
    cancelDeployment: project(
      P_DEPLOY,
      (c) => ofDeployment(c.params.deployment),
    ),
    create: async (c) => {
      const body = await c.body();
      if (body.group) {
        throw Response.forbidden("Only the owner puts projects in folders");
      }
      allServers(c, body.servers, USE);
    },
    update: async (c) => {
      await project(P_DEPLOY)(c);
      const body = await c.body();
      if ("group" in body) {
        throw Response.forbidden(
          "Only the owner moves projects between folders",
        );
      }
      allServers(c, body.servers, USE);
    },
    del: project(P_DEPLOY),
    deployProject: project(P_DEPLOY),
    rollbackProject: project(P_DEPLOY),
    restartProject: project(P_DEPLOY),
    setStoppedProject: project(P_DEPLOY),
    clearCache: project(P_DEPLOY),
  },
  streams: {
    openLogs: openStream("logs"),
    openBuild: openStream("build"),
    openMetrics: openStream("metrics"),
    openCapacity: openStream("capacity"),
    openExec: openStream("exec"),
    openTerminal: openStream("terminal"),
    openHostTerminal: openStream("host"),
    input: ownStream,
    read: ownStream,
    close: ownStream,
  },
  variables: {
    list: variables,
    create: variables,
    importEnv: variables,
    update: variables,
    del: variables,
    reveal: variables,
    exportEnv: variables,
    resolve: variables,
  },
  domains: {
    list: project(VIEW, (c) => Promise.resolve(c.query.project)),
    create: project(P_DEPLOY, async (c) => (await c.body()).project),
    addTestDomain: project(P_DEPLOY, async (c) => (await c.body()).project),
    appDomainInfo: "allow",
    cloudflareConnection: "allow",
    get: project(VIEW, ofDomain),
    check: project(P_DEPLOY, ofDomain),
    update: project(P_DEPLOY, ofDomain),
    setLogin: project(P_DEPLOY, ofDomain),
    removeLogin: project(P_DEPLOY, ofDomain),
    setUpCloudflare: project(P_DEPLOY, ofDomain),
    del: project(P_DEPLOY, ofDomain),
    connectCloudflareToken: "owner",
    authorizeCloudflare: "owner",
    disconnectCloudflare: "owner",
  },
  ai: {
    status: "allow",
    draft: "allow",
    fix: project(VIEW, async (c) => ofDeployment((await c.body()).deployment)),
    applyAiFix: project(P_DEPLOY, async (c) => (await c.body()).project),
  },
  templates: {
    list: "allow",
    get: "allow",
    versions: "allow",
    render: "allow",
  },
  // The handlers allow only the member's own connections and shared ones
  // (usableIntegration), so the new-project form can list their repositories.
  gitIntegrations: {
    list: "allow",
    repositories: "filtered",
    branches: "filtered",
    refresh: "filtered",
  },
  registries: { list: "allow" },
  storages: { list: "allow" },
  alertEvents: { list: "filtered" },
  // The audit log (PLAN §35.7): the handler narrows to their own entries.
  auditEvents: { list: "filtered", exportCsv: "filtered" },
  // Cloud machines (PLAN §33.8): the handlers check the connection's owner
  // or a cloud operator's Power and Launch on it.
  cloudMachines: {
    connections: "filtered",
    launch: "filtered",
    launchStatus: "filtered",
    launchOutput: "filtered",
    abandon: "filtered",
    machine: server(SEE),
    power: server(SEE),
    keepOn: server(SEE),
    powerSchedule: "owner",
    resize: "owner",
    growDisk: "owner",
    unlink: "owner",
    terminate: "owner",
    instances: "owner",
    link: "owner",
    installRemotely: "owner",
  },
  networks: "owner",
  alertRules: "owner",
  rentals: "owner",
  hosting: "owner",
  earnings: "owner",
  market: "owner",
  // The handlers check who manages whom (lib/access/grants.ts).
  access: {
    me: "allow",
    members: "filtered",
    member: "filtered",
    grantAccess: "filtered",
    revokeAccess: "filtered",
    setWorkingHours: "filtered",
    allowOutsideHours: "filtered",
    setSharedVariableAccess: "owner",
    // The handler checks who manages whom, and that a lead may open tunnels.
    setTunnelAccess: "filtered",
  },
};

/** What a member outside their working hours may still call: who they are, and when they're back. */
const OPEN_ALWAYS = new Set([
  "access.me",
  "security.state",
  "security.confirm",
  "security.passkeyOptions",
  "security.confirmPasskey",
  "payments.summary",
]);
const UNSCOPED = new Set([
  "auth",
  "me",
  "tenantMemberships",
  "tenants",
  "agents",
  // A user's own cloud connections, not a workspace's (PLAN §33.2).
  "clouds",
]);

const refuse = (e: unknown) =>
  e instanceof Response
    ? e
    : Response.json({ message: String(e) }, { status: 500 });

export default {
  // After the guard (100000), before attack mode and fresh 2FA (90000).
  priority: 95_000,
  pre: async ({ req, scope, name }) => {
    if (UNSCOPED.has(scope)) return;
    const access = await accessOf(req).catch(() => undefined);
    if (!access || access.owner) return;
    const key = `${scope}.${name ?? ""}`;

    if (!access.open && !OPEN_ALWAYS.has(key)) {
      await onOutsideSchedule(req, access, key).catch(() => {});
      return Response.json({
        message: "Outside your working hours",
        code: "OUTSIDE_SCHEDULE",
        ...(access.nextOpen ? { opensAt: access.nextOpen.toISOString() } : {}),
      }, { status: 403 });
    }

    const scoped = RULES[scope];
    if (!scoped) return; // not a protected area
    const rule = scoped === "owner" ? "owner" : scoped[name ?? ""];
    if (!rule) {
      return Response.forbidden("You don't have access to this");
    }
    if (rule === "owner") {
      return Response.forbidden("Only the owner can do that");
    }
    if (rule === "allow" || rule === "filtered") return;

    try {
      await rule({
        req,
        access,
        name: name ?? "",
        params: paramsAsJson(req),
        query: queryAsJson(req) as Record<string, unknown>,
        body: () => requestJson(req),
      });
    } catch (e) {
      return refuse(e);
    }
  },
  post: async ({ req, res, scope, name }) => {
    if (!res.ok || req.method === "GET") return;
    if (
      !["servers", "projects", "serverGroups", "projectGroups", "access"]
        .includes(scope)
    ) return;
    const access = await accessOf(req).catch(() => undefined);
    if (!access) return;
    // What members see moved: work it out again (this instance at once).
    forgetAccess(access.tenant);

    try {
      if (scope === "projects" && name === "create" && !access.owner) {
        const body = await res.clone().json();
        await onProjectCreated(access, String(body._id));
      } else if (name === "del") {
        // Grants on what's gone go with it.
        const gone = paramsAsJson<{ id?: string }>(req).id;
        if (id(gone)) {
          await accessGrantModel.deleteMany({
            tenant: access.tenant,
            "target.id": new ObjectId(gone),
          });
        }
      }
    } catch {
      // The response stands; a stale grant is harmless (expand skips what's gone).
    }
  },
} satisfies THook;
