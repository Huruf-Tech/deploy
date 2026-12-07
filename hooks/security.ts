import type { THook } from "@/core/http/hooks.ts";
import { paramsAsJson } from "@/core/http/utils.ts";
import { withAuthGuard } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthGuard.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { attackMode, isAttackModeAdmin } from "@/lib/security/attackMode.ts";
import {
  credentialOf,
  hasFreshStepUp,
  hasShellUnlock,
  isApiKey,
  isCookieSession,
  refuseWithoutStepUp,
  shellLocked,
} from "@/lib/security/stepUp.ts";
import { requestJson } from "@/lib/core/requestJson.ts";
import {
  isRootWithoutAdmin,
  onImpersonation,
  onMemberRoleRefused,
  onRootWithoutAdmin,
  onUserChanged,
} from "@/lib/security/tripwires.ts";

/**
 * Tripwires, attack mode and fresh 2FA (PLAN §31). Every check reads what the
 * guard already resolved for the request (cached per request) and attack
 * mode's 5 s cache, so a normal request costs no extra query.
 */

const SHELLS = new Set(["openExec", "openTerminal", "openHostTerminal"]);
const REVEALS = new Set(["reveal", "exportEnv"]);
const CLOUD_SCOPES = new Set(["clouds", "cloudMachines"]);

/** Attack mode: open to everyone, so apps keep running and admins can get in. */
const OPEN_SCOPES = new Set(["agents", "ingress", "githubHooks"]);
const OPEN_HANDLERS = new Set([
  "payments.webhook",
  "walletTopups.webhook",
  // MCP's read tools keep working; its changes are refused on their inner calls.
  "mcp.call",
]);
const OPEN_AUTH = /^\/auth\/api\/(sign-in|sign-out|two-factor|passkey)\b/;
/** Reads still refused in attack mode: they hand out secrets, open streams or change things. */
const CLOSED_READS: Record<string, Set<string> | "all"> = {
  streams: "all",
  variables: new Set(["exportEnv", "resolve"]),
  servers: new Set(["installCommand"]),
  domains: new Set(["authorizeCloudflare", "cloudflareCallback"]),
};

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

function openInAttackMode(req: Request, scope: string, name?: string) {
  if (OPEN_SCOPES.has(scope) || OPEN_HANDLERS.has(`${scope}.${name}`)) {
    return true;
  }
  if (scope === "auth" && OPEN_AUTH.test(new URL(req.url).pathname)) {
    return true;
  }
  if (!READS.has(req.method)) return false;
  const closed = CLOSED_READS[scope];
  return !(closed === "all" || (name && closed?.has(name)));
}

const attackModeRefusal = () =>
  Response.json({
    message:
      "The platform is in attack mode: changes, secrets and shells are paused",
    code: "ATTACK_MODE",
  }, { status: 423 });

const ADMIN_PATHS = /\/admin\/(create-user|set-role|update-user)\/?$/;

export default {
  // After the guard (100000), whose result this reads; before the rest.
  priority: 90_000,
  pre: async ({ req, scope, name }) => {
    // Agents poll all the time and carry no session: nothing here applies.
    if (scope === "agents") return;
    const session = await withAuthSession(req, true).catch(() => undefined);

    if (session) {
      const { policies } = await withAuthGuard(req);
      if (isRootWithoutAdmin(session.user.role, policies)) {
        await onRootWithoutAdmin(
          req,
          session.user._id,
          `${req.method} ${scope}.${name ?? ""}`,
        );
        return Response.json({
          message: "Refused: this account isn't allowed full access",
          code: "ROOT_REFUSED",
        }, { status: 403 });
      }
    }

    if ((await attackMode()).on && !openInAttackMode(req, scope, name)) {
      const admin = session && isCookieSession(session) &&
        isAttackModeAdmin(session.user._id);
      if (!admin) return attackModeRefusal();
    }

    const shell = scope === "streams" && !!name && SHELLS.has(name);
    const reveal = scope === "variables" && !!name && REVEALS.has(name);
    if (shell && session && credentialOf(session)) {
      // An API key or an AI assistant: its person unlocked this server with a
      // 2FA code in the last 10 minutes (PLAN §34.10). Keys used to need nothing.
      const { server } = await requestJson(req);
      if (!await hasShellUnlock(session, server)) return shellLocked();
    } else if ((shell || reveal) && session && !isApiKey(session)) {
      if (!await hasFreshStepUp(session)) {
        return await refuseWithoutStepUp(session);
      }
    }

    // Every cloud change (PLAN §33, owner 2026-12-05): a person in the
    // dashboard with a 2FA code from the last 10 minutes, like a shell.
    if (CLOUD_SCOPES.has(scope) && !READS.has(req.method) && session) {
      if (!isCookieSession(session)) {
        return Response.json({
          message:
            "Cloud changes are made from the dashboard, not with API keys",
        }, { status: 403 });
      }
      if (!await hasFreshStepUp(session)) {
        return await refuseWithoutStepUp(session);
      }
    }
  },
  post: async ({ req, res, scope, name }) => {
    if (scope === "agents") return;
    try {
      // Shell opens are audit entries (hooks/audit.ts, PLAN §35.4).
      if (scope === "auth") {
        const path = new URL(req.url).pathname;
        if (/\/admin\/impersonate-user\/?$/.test(path)) {
          const session = await withAuthSession(req, true).catch(() => {});
          await onImpersonation(req, session?.user._id, res.status);
        } else if (res.ok && ADMIN_PATHS.test(path)) {
          const body = await res.clone().json().catch(() => ({}));
          await onUserChanged(req, String(body?.user?.id ?? ""));
        }
        return;
      }
      if (
        scope === "users" && res.ok && (name === "create" || name === "update")
      ) {
        const id = name === "create"
          ? (await res.clone().json())._id
          : (paramsAsJson(req) as { id?: string }).id;
        const session = await withAuthSession(req, true).catch(() => {});
        await onUserChanged(req, String(id ?? ""), session?.user._id);
        return;
      }
      if (res.status === 403) {
        // A member whose stored role the cascade refused: someone wrote it.
        const tenant = await withTenant(req, true).catch(() => undefined);
        if (!tenant?.getParentMember) return;
        const { policies } = await withAuthGuard(req);
        if (!policies.length) await onMemberRoleRefused(req, tenant.member);
      }
    } catch {
      // A tripwire never breaks the response it watches.
    }
  },
} satisfies THook;
