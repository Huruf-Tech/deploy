import { ObjectId } from "mongodb";
import type { THook } from "@/core/http/hooks.ts";
import { paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import {
  type TAuthSession,
  withAuthSession,
} from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { mongodb } from "@/database.ts";
import { requestJson } from "@/lib/core/requestJson.ts";
import { onShellOpened } from "@/lib/security/tripwires.ts";
import {
  auditLater,
  auditNote,
  auditNoteOf,
  auditWho,
  overVolume,
  recordAudit,
  taggedVia,
  type TAuditEntry,
} from "@/lib/audit/audit.ts";

/**
 * The audit log (PLAN §35.5): every change made by a person or a program, and
 * a short list of sensitive reads, one entry a request, written after the
 * response without it waiting. Never a value: body fields are kept as names.
 */

/** Never recorded, and the hook returns before anything else: no user, or the poll path. */
export const SKIP_SCOPES: Record<string, string> = {
  agents: "Agents carry no user; the poll path gains no DB operation (§20.2)",
  ingress: "Traefik and frps carry no user",
  githubHooks:
    "GitHub's push hooks carry no user; a push deploy is a deployment",
  mcp:
    "The MCP layer records each tool call itself, once (§35.8); its inner calls carry the tool",
};

/** Writes (and read-only POSTs) left out on purpose, each with its reason (§35.2). */
export const SKIP: Record<string, string> = {
  "auth.handleAuth":
    "Sign-ins, passwords, 2FA and passkeys: not now (§35.13); impersonation and new admins are security events",
  "oauth.token": "OAuth protocol: an app swaps a code for a token, no user",
  "oauth.revoke": "OAuth protocol: an app drops its own token",
  "oauth.userinfo": "OAuth protocol: a read",
  "payments.webhook":
    "A gateway's webhook: no user; a payment is a ledger entry",
  "walletTopups.webhook":
    "A gateway's webhook: no user; a payment is a ledger entry",
  "streams.input": "Terminal keystrokes: chatty, and content is never recorded",
  "streams.close": "Closing a view: chatty",
  "streams.openMetrics": "A read-only view the dashboard reopens",
  "streams.openCapacity": "A read-only view the dashboard reopens",
  "security.passkeyOptions": "A passkey challenge: read-only",
  "security.confirm": "Fresh 2FA: not now (§35.13)",
  "security.confirmPasskey": "Fresh 2FA: not now (§35.13)",
  "security.setAttack": "Attack mode is a security event already (§31)",
  "templates.render": "Read-only: renders a preview",
  "ai.draft": "Read-only: returns a suggestion (applying it is ai.applyAiFix)",
  "ai.fix": "Read-only: returns a suggestion (applying it is ai.applyAiFix)",
  "servers.ping": "Read-only: a reachability check",
  "domains.check": "Re-checks DNS; the dashboard repeats it",
  "gitIntegrations.refresh": "Re-reads the repository list from GitHub",
  "users.addFcmToken": "A device's push token",
  "payments.setupCard":
    "Opens the card form; payments.finishCard records the card",
};

/** Reads that hand out secrets, join tokens, shells or logs (§35.1). */
export const SENSITIVE = new Set([
  "variables.reveal",
  "variables.exportEnv",
  "variables.resolve",
  "servers.installCommand",
  "streams.openTerminal",
  "streams.openHostTerminal",
  "streams.openExec",
  "streams.openLogs",
  "streams.openBuild",
]);
/** Shells are never folded: each one is worth seeing, and may email the owner. */
export const SHELLS = new Set([
  "streams.openTerminal",
  "streams.openHostTerminal",
  "streams.openExec",
]);

/** Platform admin routes (§35.7): account entries on Admin → Audit log, never a customer's log. */
export const STAFF_SCOPES = new Set([
  "plans",
  "billingAdmin",
  "rentalsAdmin",
  "paymentsAdmin",
  "envs",
  "users",
  "accessControl",
  "accessControlPolicies",
  "controlPlane",
  "wallets",
  "templatesAdmin",
]);

/** A user's own things, outside any workspace (§35.3), whatever workspace the dashboard has open. */
export const ACCOUNT = new Set([
  "clouds",
  "apiKeys",
  "oauthClients",
  "oauth",
  "me",
  "tenants.create",
  "tenantMembers.create",
]);

/** What a scope's path `id` names. */
const KIND: Record<string, string> = {
  servers: "server",
  projects: "project",
  domains: "domain",
  variables: "variable",
  serverGroups: "serverFolder",
  projectGroups: "projectFolder",
  alertRules: "alertRule",
  templates: "template",
  templatesAdmin: "template",
  tunnels: "tunnel",
  registries: "registry",
  storages: "storage",
  gitIntegrations: "gitIntegration",
  clouds: "cloudConnection",
  cloudMachines: "server",
  networks: "server",
  access: "member",
  tenantInvites: "invite",
  tenantMembers: "member",
  apiKeys: "apiKey",
  oauthClients: "oauthClient",
  rentals: "rental",
  hosting: "rental",
  rentalsAdmin: "rental",
  tenants: "workspace",
  plans: "plan",
  users: "user",
  envs: "setting",
  accessControl: "role",
  accessControlPolicies: "policy",
  controlPlane: "alertRule",
  payments: "card",
  streams: "stream",
};

/** Collections whose name a delete copies before it's gone (§35.5), and the name's field. */
const NAMED: Record<string, { collection: string; field: string }> = {
  servers: { collection: "servers", field: "name" },
  projects: { collection: "projects", field: "name" },
  domains: { collection: "domains", field: "hostname" },
  variables: { collection: "variables", field: "key" },
  serverGroups: { collection: "serverGroups", field: "name" },
  projectGroups: { collection: "projectGroups", field: "name" },
  alertRules: { collection: "alertRules", field: "name" },
  storages: { collection: "storages", field: "name" },
  registries: { collection: "registries", field: "name" },
  templates: { collection: "templates", field: "name" },
  clouds: { collection: "cloudConnections", field: "name" },
};

/** Body and query fields whose ids name what an action touches. */
const REF_FIELDS = ["project", "server", "connection", "deployment", "servers"];

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const MAX_BODY = 64 * 1024;
const MAX_FIELDS = 20;

const isId = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{24}$/.test(v);
const asId = (v: unknown) =>
  isId(v) ? new ObjectId(v) : v instanceof ObjectId ? v : undefined;

function refsIn(src: Record<string, unknown>) {
  return REF_FIELDS.flatMap((f) => [src[f]].flat().slice(0, MAX_FIELDS))
    .filter(isId);
}

/** 401, 400, 422 and 429 are noise; refusals worth seeing are 403, 404, 423 and 5xx (§35.1). */
const worthRecording = (status: number) =>
  status < 400 || status === 403 || status === 404 || status === 423 ||
  status >= 500;
/** Refusals the dashboard retries, or recorded already by `onOutsideSchedule`. */
const QUIET_CODES = new Set(["STEP_UP_REQUIRED", "OUTSIDE_SCHEDULE"]);

/** What the pre hook kept of the body: names and ids, never values. */
const bodies = new WeakMap<
  Request,
  { fields: string[]; refs: string[]; named: TNamed }
>();

type TNamed = { project?: string; server?: string };
const pick = (src: Record<string, unknown>): TNamed => ({
  ...(isId(src.project) ? { project: src.project } : {}),
  ...(isId(src.server) ? { server: src.server } : {}),
});

export const actionOf = (scope: string, name?: string) =>
  `${scope}.${name ?? ""}`;
const skipped = (scope: string, action: string) =>
  scope in SKIP_SCOPES || action in SKIP;

/** One read by id, only on a delete, within the caller's workspace or account. */
async function nameBeforeDelete(
  req: Request,
  scope: string,
  session: TAuthSession,
) {
  const named = NAMED[scope];
  const id = paramsAsJson<{ id?: string }>(req).id;
  if (!named || !isId(id)) return;
  const ctx = await withTenant(req, true).catch(() => undefined);
  const mine = [
    { user: session.user._id },
    ...(ctx ? [{ tenant: ctx.tenant._id }] : []),
  ];
  const doc = await mongodb.db().collection(named.collection).findOne(
    { _id: new ObjectId(id), $or: mine },
    { projection: { [named.field]: 1, project: 1 } },
  );
  const name = doc?.[named.field];
  if (typeof name !== "string") return;
  auditNote(req, {
    target: { kind: KIND[scope] ?? scope, id, name },
    ...(doc?.project ? { refs: [doc.project] } : {}),
  });
}

async function readJson(res?: Response) {
  if (!res) return undefined;
  try {
    const text = await res.text();
    if (text.length > MAX_BODY) return undefined;
    const json = JSON.parse(text);
    return json && typeof json === "object" && !Array.isArray(json)
      ? json as Record<string, unknown>
      : undefined;
  } catch {
    return undefined;
  }
}

/** Builds and writes the entry, after the response (§35.5). */
async function record(
  req: Request,
  res: { status: number; copy?: Response },
  scope: string,
  action: string,
  session: TAuthSession,
) {
  const json = await readJson(res.copy);
  const code = res.status >= 400 && typeof json?.code === "string"
    ? json.code.slice(0, 40)
    : undefined;
  if (code && QUIET_CODES.has(code)) return;

  const staff = STAFF_SCOPES.has(scope);
  const account = staff || ACCOUNT.has(scope) || ACCOUNT.has(action);
  const ctx = account
    ? undefined
    : await withTenant(req, true).catch(() => undefined);

  const params = paramsAsJson<Record<string, string>>(req);
  const query = READS.has(req.method)
    ? queryAsJson(req) as Record<string, unknown>
    : {};
  const body = bodies.get(req);
  const note = auditNoteOf(req);
  const kind = KIND[scope] ?? scope;

  // Where the target comes from, in order (§35.3).
  const named = { ...body?.named, ...pick(query) };
  const noted = note?.target && asId(note.target.id);
  let target: TAuditEntry["target"] = note?.target
    ? {
      kind: note.target.kind,
      ...(noted ? { id: noted } : {}),
      ...(note.target.name ? { name: note.target.name.slice(0, 120) } : {}),
    }
    : isId(params.id)
    ? { kind, id: new ObjectId(params.id) }
    : named.project
    ? { kind: "project", id: new ObjectId(named.project) }
    : named.server
    ? { kind: "server", id: new ObjectId(named.server) }
    : undefined;
  if (!target && isId(json?._id)) {
    target = { kind, id: new ObjectId(json._id) };
  }
  const name = target?.name ??
    (target?.id && json && String(json._id) === String(target.id) &&
        typeof json.name === "string"
      ? json.name.slice(0, 120)
      : undefined);
  if (target && name) target = { ...target, name };

  const refs = [
    ...new Set(
      [
        target?.id,
        ...note?.refs ?? [],
        ...body?.refs ?? [],
        ...refsIn(query),
        ...Object.values(params),
        json?.project,
        json?.server,
      ].map(asId).filter((id): id is ObjectId => !!id).map(String),
    ),
  ].map((id) => new ObjectId(id));

  const who = auditWho(req, session, ctx);
  const entry: TAuditEntry = {
    ...who,
    ...(staff ? { staff: true } : {}),
    action,
    ...(target ? { target } : {}),
    ...(refs.length ? { refs } : {}),
    ...(body?.fields.length ? { fields: body.fields } : {}),
    ...(note?.detail ? { detail: note.detail.slice(0, 200) } : {}),
    status: res.status,
    ...(code ? { code } : {}),
  };
  // A shell opened: the notice to the owner decides `notified` (§35.4).
  if (SHELLS.has(action) && res.status < 400 && isId(json?.session)) {
    return await onShellOpened(req, entry, json.session);
  }
  const fold = (SENSITIVE.has(action) && !SHELLS.has(action)) ||
    await overVolume(who.tenant);
  await recordAudit(entry, { fold });
}

export default {
  // After the guard (100000), before access (95000), so access reuses the parse.
  priority: 97_000,
  pre: async ({ req, scope, name }) => {
    if (READS.has(req.method) || skipped(scope, actionOf(scope, name))) return;
    const session = await withAuthSession(req, true).catch(() => undefined);
    if (!session) return;
    if (req.method === "DELETE") {
      await nameBeforeDelete(req, scope, session).catch(() => {});
    }
    if (!req.headers.get("content-type")?.includes("json")) return;
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return;
    const body = await requestJson(req);
    bodies.set(req, {
      fields: Object.keys(body).slice(0, MAX_FIELDS),
      refs: refsIn(body),
      named: pick(body),
    });
  },
  post: async ({ req, res, scope, name }) => {
    const action = actionOf(scope, name);
    if (skipped(scope, action)) return;
    if (READS.has(req.method) && !SENSITIVE.has(action)) return;
    if (!worthRecording(res.status)) return;
    // An MCP tool reading logs is recorded once, as the tool call (§35.8).
    if (
      SENSITIVE.has(action) && !SHELLS.has(action) &&
      taggedVia(req)?.kind === "mcp"
    ) return;
    // Resolved by the guard and cached for the request: no query.
    const session = await withAuthSession(req, true).catch(() => undefined);
    if (!session) return;
    // The response's ids and name, or a refusal's code; never a secret read's body.
    const wanted = res.body &&
      res.headers.get("content-type")?.includes("json") &&
      (res.status >= 400 || !READS.has(req.method) && !SENSITIVE.has(action) ||
        SHELLS.has(action));
    const copy = wanted ? res.clone() : undefined;
    auditLater(() =>
      record(req, { status: res.status, copy }, scope, action, session)
    );
  },
} satisfies THook;
