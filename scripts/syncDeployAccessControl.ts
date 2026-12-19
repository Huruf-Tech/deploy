import { ACManager } from "@/plugins/Huruf-Tech/thunder-core/lib/accessControlManager.ts";
import { accessControlPolicyModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/accessControlPolicy.ts";
import { accessControlModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/accessControl.ts";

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
  // Status widgets (PLAN §39.5): anyone with a widget's token sees what it shows, as a page or JSON.
  await ACManager.resolvePolicy("public", ["status.embed", "status.json"]);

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
    // Members and their access (PLAN §32); the handlers check who manages whom.
    "access",
    // The market, renting machines out and their earnings (PLAN §30):
    // everyone looks; changes check for the owner.
    "market",
    "hosting",
    "earnings",
    "networks",
    "alertRules",
    "alertEvents",
    // Uptime and status widgets (PLAN §39.5): members see their projects';
    // making a widget needs deploy rights on it (checked inside).
    "uptime",
    "statusWidgets",
    // The audit log (PLAN §35.7): the owner sees everyone's, others their own.
    "auditEvents",
    // Attack mode's state and 2FA confirmation; switching checks for the listed admins (PLAN §31).
    "security",
    // Cloud machines (PLAN §33): a user's own connections, and machines in a
    // workspace (the access hook decides who does what).
    "clouds",
    "cloudMachines",
    // The MCP server (PLAN §34): what a tool may call is narrowed further by
    // the token's `mcp.*` scopes below.
    "mcp",
    // Tunnels (PLAN §38): the handlers check "may open tunnels".
    "tunnels",
  ]);
  // MCP scopes (PLAN §34.3). A scope is a policy name, and a token's scopes
  // pick which of its role's policies apply: a token granted `mcp.read`
  // reaches only these routes, so each tier is enforced by RBAC on every inner
  // call a tool makes. The roles below hold these policies for that reason.
  const mcpPolicies: [string, string, string[]][] = [
    ["mcp.read", "See your servers, projects, deployments, logs and alerts", [
      "mcp",
      "me.get",
      "tenantMemberships.get",
      "access.me",
      "servers.get",
      "servers.liveness",
      "servers.profile",
      "servers.partitions",
      "projects.list",
      "projects.get",
      "projects.placementInfo",
      "projects.releases",
      "projects.reach",
      "projects.deployments",
      "projects.deployment",
      "alertEvents.list",
      "alertRules.list",
      "uptime.list",
      "uptime.get",
      "statusWidgets.list",
      "domains.list",
      "domains.get",
      "variables.list",
      "streams.openLogs",
      "streams.openBuild",
      "streams.read",
      "streams.close",
    ]],
    [
      "mcp.operate",
      "Deploy, cancel, roll back, restart, stop and start projects",
      [
        "mcp",
        "projects.deployProject",
        "projects.cancelDeployment",
        "projects.rollbackProject",
        "projects.restartProject",
        "projects.setStoppedProject",
        "projects.clearCache",
      ],
    ],
    [
      "mcp.manage",
      "Create, change and delete projects, variables, domains, alert rules and status widgets",
      [
        "mcp",
        // A new project answers with its internal addresses.
        "projects.get",
        "projects.create",
        "projects.update",
        "projects.del",
        "variables.create",
        "variables.update",
        "variables.del",
        "domains.create",
        "domains.check",
        "domains.update",
        "domains.del",
        "alertRules.list",
        "alertRules.create",
        "alertRules.update",
        "alertRules.del",
        "statusWidgets.list",
        "statusWidgets.create",
        "statusWidgets.del",
      ],
    ],
    // Commands on servers and in containers (§34.10): every server needs its
    // person's 2FA code first (hooks/security.ts), whatever the scope.
    [
      "mcp.shell",
      "Run commands on servers and in containers, after you give the assistant a 2FA code",
      [
        "mcp",
        "projects.get",
        "security.unlockServerShell",
        "streams.openExec",
        "streams.openHostTerminal",
        "streams.input",
        "streams.read",
        "streams.close",
      ],
    ],
  ];
  const mcp = [];
  let mcpShell;
  for (const [name, description, permissions] of mcpPolicies) {
    const policy = await ACManager.resolvePolicy(name, permissions);
    // Shell commands only for the roles that hold `shell` (deployers don't).
    if (name === "mcp.shell") mcpShell = policy;
    else mcp.push(policy);
    // Shown on the consent screen instead of the scope's name.
    await accessControlPolicyModel.updateOne({ name }, {
      $set: { description },
    });
  }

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
    ...mcp,
    mcpShell!,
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
    ...mcp,
  ];

  await ACManager.resolveRole("operator", [...member, shell, mcpShell!]);
  await ACManager.resolveRole("deployer", member);
  // resolveRole only adds: earlier syncs gave deployers mcp.shell through `member`.
  await accessControlModel.updateOne({ role: "deployer" }, {
    $pull: { policies: mcpShell!._id },
  });
  // Access per server and project (PLAN §32): the roles only decide who may
  // invite; what a member reaches comes from their grants (hooks/access.ts).
  // A lead invites members; members invite nobody (one level).
  await ACManager.resolveRole("lead", [...member, shell, mcpShell!]);
  await ACManager.resolveRole("member", [...member, shell, mcpShell!]);
  // Cloud operators (PLAN §33.8): members who may also hold the cloud
  // connections the owner shares with them. Only the owner invites them.
  await ACManager.resolveRole("cloudOperator", [...member, shell, mcpShell!]);

  await ACManager.setSubRole("user", [
    "lead",
    "member",
    "cloudOperator",
    "operator",
    "deployer",
  ]);
  await ACManager.setSubRole("admin", [
    "lead",
    "member",
    "cloudOperator",
    "operator",
    "deployer",
  ]);
  await ACManager.setSubRole("lead", ["member"]);
};

if (import.meta.main) {
  await syncDeployAccessControl();
  Deno.exit();
}
