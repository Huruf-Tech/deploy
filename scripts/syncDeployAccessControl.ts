import { ACManager } from "@/plugins/Huruf-Tech/thunder-core/lib/accessControlManager.ts";

/**
 * Huruf Deploy permissions (PLAN §16 Phase 0). Idempotent: ACManager upserts
 * and $addToSet's. Each phase appends the scopes of the routers it adds.
 *
 * Invited members get the intersection of their inviter's policies and their
 * own role's, so the owner decides who gets shells by the role they invite with.
 */
export const syncDeployAccessControl = async () => {
  // Agents authenticate by signature inside the handlers, so the router is open to guests.
  await ACManager.resolvePolicy("public", ["agents"]);
  // GitHub's redirects and webhooks: authorized by signed state / HMAC inside the handlers.
  await ACManager.resolvePolicy("public", ["githubHooks"]);
  // Let's Encrypt and Traefik: challenges are public, the config needs a token.
  await ACManager.resolvePolicy("public", ["ingress"]);
  // Cloudflare's sign-in redirect: authorized by its signed state inside (PLAN §14).
  await ACManager.resolvePolicy("public", ["domains.cloudflareCallback"]);
  // Payment gateway webhooks: verified by the gateway's signature inside (PLAN §25.6).
  await ACManager.resolvePolicy("public", ["payments.webhook"]);

  const finance = await ACManager.resolvePolicy("finance", [
    // Everyone sees plan & usage; subscribe/cancel check for the owner.
    "billing",
    // Cards and Add funds; every handler but config checks for the owner.
    "payments",
  ]);

  const deploy = await ACManager.resolvePolicy("deploy", [
    "servers",
    "variables",
    "gitIntegrations",
    "templates",
    // The AI assistant; the plan decides whether it answers.
    "ai",
    "streams.openLogs",
    "streams.openMetrics",
    "streams.input",
    "streams.read",
    "streams.close",
    "streams.openBuild",
    "streams.openCapacity",
    "projects",
    "projectGroups",
    "serverGroups",
    "registries",
    "domains",
    "storages",
    // Rented servers (PLAN §26): everyone sees them; renting checks for the owner.
    "rentals",
    // The market, renting machines out and their earnings (PLAN §30):
    // everyone looks; changes check for the owner.
    "market",
    "hosting",
    "earnings",
    "networks",
    "alertRules",
    "alertEvents",
    // Attack mode's state and 2FA confirmation; switching checks for the listed admins (PLAN §31).
    "security",
  ]);
  // Older setups granted every stream handler through `deploy`.
  await ACManager.denyFromPolicy("deploy", ["streams"]);

  // Shells run arbitrary commands on servers and in containers: granted separately.
  const shell = await ACManager.resolvePolicy("shell", [
    "streams.openExec",
    "streams.openTerminal",
    "streams.openHostTerminal",
  ]);
  // Give an API key the scope ["variableApi"] to let it read resolved variables only.
  const variableApi = await ACManager.resolvePolicy("variableApi", [
    "variables.resolve",
  ]);
  // Give an API key the scope ["domainApi"] to add and check a project's
  // domains only, e.g. a storefront adding its customers' domains (PLAN §14).
  const domainApi = await ACManager.resolvePolicy("domainApi", [
    "domains.list",
    "domains.get",
    "domains.create",
    "domains.check",
    "domains.del",
  ]);
  await ACManager.resolveRole("user", [
    deploy,
    finance,
    shell,
    variableApi,
    domainApi,
  ]);

  // Roles a workspace owner can invite members with.
  const member = [
    "public",
    "developer",
    "iam",
    "media",
    deploy,
    variableApi,
    domainApi,
  ];

  await ACManager.resolveRole("operator", [...member, shell]);
  await ACManager.resolveRole("deployer", member);

  await ACManager.setSubRole("user", ["operator", "deployer"]);
  await ACManager.setSubRole("admin", ["operator", "deployer"]);
};

if (import.meta.main) {
  await syncDeployAccessControl();
  Deno.exit();
}
