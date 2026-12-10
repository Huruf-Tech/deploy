import type { ThunderSDK } from "thunder-sdk"

import { getLocalPath } from "@/core/lib/utils"

export type TAuditEntry = Awaited<
  ReturnType<typeof ThunderSDK.auditEvents.list>
>["results"][number]

type TT = (key: string, options?: Record<string, unknown>) => string

/**
 * Each action as a sentence (PLAN §35.9). An action without one shows raw,
 * so a new route still reads as something.
 */
export const ACTIONS: Record<string, string> = {
  "mcp.connected": "Connected an AI assistant",
  "projects.create": "Created a project",
  "projects.update": "Changed a project's settings",
  "projects.del": "Deleted a project",
  "projects.deployProject": "Deployed a project",
  "projects.rollbackProject": "Rolled back a project",
  "projects.restartProject": "Restarted a project",
  "projects.setStoppedProject": "Stopped or started a project",
  "projects.clearCache": "Cleared a project's build cache",
  "projects.cancelDeployment": "Cancelled a deployment",
  "projectGroups.create": "Created a project folder",
  "projectGroups.update": "Changed a project folder",
  "projectGroups.del": "Deleted a project folder",
  "servers.update": "Changed a server",
  "servers.del": "Removed a server",
  "servers.accept": "Accepted a server",
  "servers.reject": "Rejected a server",
  "servers.bootstrap": "Set up a server over SSH",
  "servers.installCommand": "Got the install command",
  "servers.prepare": "Prepared a server",
  "servers.cleanup": "Cleaned up a server",
  "servers.reboot": "Rebooted a server",
  "servers.updateAgent": "Updated a server's agent",
  "servers.updateSysbox": "Updated a machine's Sysbox",
  "tunnels.open": "Opened a tunnel",
  "tunnels.close": "Closed a tunnel",
  "tunnels.createTunnelCode": "Made a tunnel code",
  "tunnels.closeTunnelHandler": "Closed a tunnel",
  "tunnels.setTunnelPasswordHandler": "Changed a tunnel's password",
  "tunnels.addKey": "Added an SSH key",
  "tunnels.removeKey": "Removed an SSH key",
  "access.setTunnelAccess": "Changed who may open tunnels",
  "servers.setDnsName": "Changed a server's DNS name",
  "servers.moveToFolder": "Moved servers to a folder",
  "servers.clearCaches": "Cleared build caches",
  "servers.createPartition": "Created a partition",
  "servers.resizePartition": "Resized a partition",
  "servers.removePartition": "Removed a partition",
  "serverGroups.create": "Created a server folder",
  "serverGroups.update": "Changed a server folder",
  "serverGroups.del": "Deleted a server folder",
  "variables.create": "Added a variable",
  "variables.importEnv": "Imported variables",
  "variables.update": "Changed a variable",
  "variables.del": "Deleted a variable",
  "variables.reveal": "Revealed a secret",
  "variables.exportEnv": "Exported variables",
  "variables.resolve": "Read variables through the API",
  "domains.create": "Added a domain",
  "domains.addTestDomain": "Added a test domain",
  "domains.update": "Changed a domain",
  "domains.del": "Removed a domain",
  "domains.setLogin": "Set a domain's login",
  "domains.removeLogin": "Removed a domain's login",
  "domains.setUpCloudflare": "Set up Cloudflare for a domain",
  "domains.connectCloudflareToken": "Connected Cloudflare",
  "domains.disconnectCloudflare": "Disconnected Cloudflare",
  "streams.openTerminal": "Opened a shell in a container",
  "streams.openHostTerminal": "Opened a root shell on a server",
  "streams.openExec": "Ran a command in a container",
  "streams.openLogs": "Viewed logs",
  "streams.openBuild": "Viewed a build log",
  "access.grantAccess": "Gave access",
  "access.revokeAccess": "Took back access",
  "access.setWorkingHours": "Changed working hours",
  "access.allowOutsideHours": "Allowed access outside working hours",
  "access.setSharedVariableAccess": "Changed shared variable access",
  "tenantInvites.create": "Invited someone",
  "tenantInvites.del": "Withdrew an invitation",
  "tenantMembers.create": "Joined a workspace",
  "tenantMembers.update": "Changed a member",
  "tenantMembers.del": "Removed a member",
  "tenants.create": "Created a workspace",
  "tenants.update": "Changed the workspace",
  "tenants.del": "Deleted a workspace",
  "apiKeys.create": "Created an API key",
  "apiKeys.update": "Changed an API key",
  "apiKeys.del": "Deleted an API key",
  "oauthClients.create": "Created an OAuth app",
  "oauthClients.update": "Changed an OAuth app",
  "oauthClients.del": "Deleted an OAuth app",
  "oauth.consent": "Allowed an app to use the account",
  "clouds.create": "Connected a cloud account",
  "clouds.update": "Changed a cloud connection",
  "clouds.del": "Removed a cloud connection",
  "clouds.verify": "Checked a cloud connection",
  "cloudMachines.launch": "Launched a cloud machine",
  "cloudMachines.abandon": "Abandoned a launch",
  "cloudMachines.power": "Started or stopped a cloud machine",
  "cloudMachines.keepOn": "Kept a cloud machine running",
  "cloudMachines.powerSchedule": "Changed a power schedule",
  "cloudMachines.resize": "Resized a cloud machine",
  "cloudMachines.growDisk": "Grew a cloud machine's disk",
  "cloudMachines.link": "Linked a cloud machine",
  "cloudMachines.unlink": "Unlinked a cloud machine",
  "cloudMachines.terminate": "Terminated a cloud machine",
  "cloudMachines.installRemotely": "Installed the agent on a cloud machine",
  "billing.subscribe": "Changed the plan",
  "billing.cancel": "Cancelled the plan",
  "payments.addFunds": "Added funds",
  "payments.finishCard": "Added a card",
  "payments.removeCard": "Removed a card",
  "payments.setDefaultCard": "Changed the default card",
  "payments.updateAccount": "Changed billing details",
  "gitIntegrations.connect": "Connected GitHub",
  "gitIntegrations.update": "Changed a GitHub connection",
  "gitIntegrations.del": "Removed a GitHub connection",
  "registries.create": "Added a registry",
  "registries.del": "Removed a registry",
  "registries.makeDefault": "Made a registry the default",
  "storages.create": "Added a storage",
  "storages.update": "Changed a storage",
  "storages.del": "Removed a storage",
  "templates.create": "Created a template",
  "templates.update": "Changed a template",
  "templates.del": "Deleted a template",
  "templates.clone": "Copied a template",
  "templates.saveTemplateVersion": "Saved a template version",
  "alertRules.create": "Created an alert rule",
  "alertRules.update": "Changed an alert rule",
  "alertRules.del": "Deleted an alert rule",
  "networks.setPrimary": "Changed the network's primary server",
  "networks.updateMember": "Changed a server's network settings",
  "ai.applyAiFix": "Applied an AI fix",
  "rentals.request": "Asked to rent a server",
  "rentals.cancel": "Cancelled a rental",
  "rentals.pay": "Paid for a rental",
  "rentals.resize": "Asked to resize a rental",
  "earnings.claim": "Claimed earnings",
  "me.setPhoneNumber": "Changed the phone number",
  "me.verifyPhoneNumber": "Verified the phone number",
  // The platform's admin routes (Admin → Audit log).
  "plans.create": "Created a plan",
  "plans.update": "Changed a plan",
  "plans.del": "Deleted a plan",
  "billingAdmin.grant": "Granted a plan",
  "paymentsAdmin.settle": "Settled a top-up",
  "paymentsAdmin.abandon": "Abandoned a top-up",
  "paymentsAdmin.markHandled": "Marked a payment event handled",
  "rentalsAdmin.suspend": "Suspended a rental",
  "rentalsAdmin.resume": "Resumed a rental",
  "rentalsAdmin.terminate": "Ended a rental",
  "rentalsAdmin.refund": "Refunded a rental",
  "rentalsAdmin.move": "Moved a rental",
  "rentalsAdmin.cancelMove": "Cancelled a rental's move",
  "rentalsAdmin.recreatePartition": "Recreated a rental's partition",
  "rentalsAdmin.resolveDispute": "Resolved a dispute",
  "rentalsAdmin.decideRevert": "Decided on a claim reversal",
  "rentalsAdmin.closeReport": "Closed an abuse report",
  "envs.create": "Added a setting",
  "envs.update": "Changed a setting",
  "envs.del": "Removed a setting",
  "users.create": "Created a user",
  "users.update": "Changed a user",
  "users.ban": "Suspended a user",
  "users.unban": "Restored a user",
  "accessControl.create": "Created a role",
  "accessControl.update": "Changed a role",
  "accessControl.del": "Deleted a role",
  "accessControlPolicies.create": "Created a policy",
  "accessControlPolicies.update": "Changed a policy",
  "accessControlPolicies.del": "Deleted a policy",
  "controlPlane.createRuleHandler": "Created a control plane alert rule",
  "controlPlane.updateRuleHandler": "Changed a control plane alert rule",
  "controlPlane.deleteRuleHandler": "Deleted a control plane alert rule",
  "wallets.addBalance": "Added balance to a wallet",
  "wallets.transfer": "Moved money between wallets",
  "wallets.updateOverdraftLimit": "Changed a wallet's overdraft limit",
  "templatesAdmin.saveSystemVersion": "Saved a built-in template version",
}

/** The platform's admin areas, for Admin → Audit log's filter. */
export const ADMIN_AREAS: Record<string, string> = {
  plans: "Plans",
  billingAdmin: "Subscriptions",
  paymentsAdmin: "Payments",
  rentalsAdmin: "Rentals",
  users: "Users",
  accessControl: "Roles",
  accessControlPolicies: "Policies",
  envs: "Settings",
  controlPlane: "Control plane",
  wallets: "Wallets",
  templatesAdmin: "Built-in templates",
}

/** Areas for the action filter, in the order people look for them. */
export const AREAS: Record<string, string> = {
  projects: "Projects",
  projectGroups: "Project folders",
  servers: "Servers",
  serverGroups: "Server folders",
  streams: "Shells and logs",
  variables: "Variables",
  domains: "Domains",
  access: "Members and access",
  tenantInvites: "Invitations",
  tenantMembers: "Memberships",
  cloudMachines: "Cloud machines",
  clouds: "Cloud connections",
  templates: "Templates",
  gitIntegrations: "GitHub",
  registries: "Registries",
  storages: "Storage",
  alertRules: "Alert rules",
  networks: "Private network",
  billing: "Plan",
  payments: "Billing",
  rentals: "Rentals",
  apiKeys: "API keys",
  oauthClients: "OAuth apps",
  tenants: "Workspace",
  mcp: "AI assistants",
  tunnels: "Tunnels",
}

export const actionLabel = (t: TT, action: string) =>
  ACTIONS[action]
    ? t(ACTIONS[action])
    : action.startsWith("mcp.")
      ? t("Assistant used {{tool}}", { tool: action.slice(4) })
      : action

/** "Dashboard", "API key ci-deploy", "Claude (OAuth)", "Claude · deploy_project". */
export function viaLabel(t: TT, via: TAuditEntry["via"]) {
  if (via.kind === "dashboard") return t("Dashboard")
  if (via.kind === "apiKey")
    return via.name ? t("API key {{name}}", { name: via.name }) : t("API key")
  if (via.kind === "oauth")
    return via.name ? t("{{name}} (OAuth)", { name: via.name }) : t("OAuth app")
  if (via.kind === "ssh") return t("SSH tunnel")
  const app = via.name ?? t("AI assistant")
  return via.tool ? `${app} · ${via.tool}` : app
}

export const VIAS = [
  ["dashboard", "Dashboard"],
  ["apiKey", "API key"],
  ["oauth", "OAuth app"],
  ["mcp", "AI assistant"],
  ["ssh", "SSH tunnel"],
] as const

/** Done, Refused or Failed, from the HTTP status. */
export function outcomeOf(status: number) {
  if (status < 400) return { label: "Done", tone: "success" } as const
  if (status < 500) return { label: "Refused", tone: "warning" } as const
  return { label: "Failed", tone: "danger" } as const
}

/** Where a target's page is, while it exists. */
export function targetPath(target: TAuditEntry["target"]) {
  if (!target?.id || target.exists === false) return undefined
  if (target.kind === "server")
    return getLocalPath(`infrastructure/servers/${target.id}`)
  if (target.kind === "project")
    return getLocalPath(`applications/projects/${target.id}`)
  return undefined
}

const KINDS: Record<string, string> = {
  server: "Server",
  project: "Project",
  variable: "Variable",
  domain: "Domain",
  serverFolder: "Server folder",
  projectFolder: "Project folder",
  member: "Member",
  invite: "Invitation",
  apiKey: "API key",
  oauthClient: "OAuth app",
  cloudConnection: "Cloud connection",
  template: "Template",
  registry: "Registry",
  storage: "Storage",
  alertRule: "Alert rule",
  gitIntegration: "GitHub connection",
  rental: "Rental",
  workspace: "Workspace",
  card: "Card",
  stream: "Stream",
  plan: "Plan",
  user: "User",
  setting: "Setting",
  role: "Role",
  policy: "Policy",
}

export const targetKindLabel = (t: TT, kind: string) =>
  KINDS[kind] ? t(KINDS[kind]) : kind
