import { Outlet } from "react-router"
import {
  IconActivity,
  IconBell,
  IconBox,
  IconCreditCard,
  IconWallet,
  IconReceipt2,
  IconReportMoney,
  IconBucket,
  IconCloud,
  IconSparkles,
  IconCash,
  IconServerBolt,
  IconBuildingStore,
  IconCoin,
  IconHistory,
  IconActivityHeartbeat,
  IconListSearch,
  IconBraces,
  IconBrandGithub,
  IconFolders,
  IconNetwork,
  IconRocket,
  IconTemplate,
  IconLock,
  IconShieldCheck,
  IconUserShield,
  IconScale,
  IconFlag,
  IconUsers,
  IconWorldShare,
  IconTrash,
  IconSettingsCode,
} from "@tabler/icons-react"
import { ThunderSDK } from "thunder-sdk"

import type { TRoutesOverride } from "@/core/types"
import { regroup } from "@/lib/regroup"
import Overview from "@/pages/overview"
import Variables from "@/pages/variables"
import Tunnels from "@/pages/tunnels"
import GitHub from "@/pages/github"
import Templates from "@/pages/templates"
import TemplateDetail from "@/pages/templates/Detail"
import Projects from "@/pages/projects"
import NewProject from "@/pages/projects/NewProject"
import ProjectDetail from "@/pages/projects/Detail"
import Registries from "@/pages/registries"
import Storage from "@/pages/storage"
import Billing from "@/pages/billing"
import BillingAdmin from "@/pages/billing/Admin"
import Payments from "@/pages/billing/Payments"
import PaymentsAdmin from "@/pages/billing/PaymentsAdmin"
import RentalsAdmin from "@/pages/admin/Rentals"
import { DisputeReview, ReportReview } from "@/pages/admin/RentalReview"
import { DisputesPage, ReportsPage } from "@/pages/admin/Cases"
import Market from "@/pages/market"
import Earnings from "@/pages/earnings"
import ControlPlane from "@/pages/admin/ControlPlane"
import Network from "@/pages/network"
import AlertRules from "@/pages/alerts"
import AlertHistory from "@/pages/alerts/History"
import Uptime from "@/pages/uptime"
import AuditLog from "@/pages/audit"
import Members from "@/pages/members"
import Clouds from "@/pages/clouds"
import AiAccess from "@/pages/ai-access"
import CloudConnection from "@/pages/clouds/Connection"
import Member from "@/pages/members/Member"
import { isOwnerNow } from "@/hooks/use-access"

/** Nav groups follow PLAN §15.2; each phase adds its group with a priority in that order. */
export const routes: TRoutesOverride = {
  overview: { Component: Overview },

  // Served by the thunder-core auth app (/auth), not this dashboard.
  apiKeys: { display: false },
  oauthClients: { display: false },
  tenantMembers: { display: false },
  tenantInvites: { display: false },
  tenants: { display: false },

  users: regroup("users", "Admin", {
    name: "Users",
    icon: IconUserShield,
  }),
  accessControl: regroup("accessControl", "Admin", {
    name: "Roles",
    icon: IconShieldCheck,
  }),
  // Accounts and workspaces their owners deleted (thunder-core): cancellable
  // during the grace period, then kept for retention and purged.
  deletionRequests: regroup("deletionRequests", "Admin", {
    name: "Deletion requests",
    icon: IconTrash,
  }),
  // Platform settings stored in the database (Stripe keys and the like).
  envs: regroup("envs", "Admin", {
    name: "Platform settings",
    icon: IconSettingsCode,
  }),
  // Members get policies.get for utility reads; only admins manage them.
  accessControlPolicies: regroup("accessControlPolicies", "Admin", {
    name: "Policies",
    icon: IconLock,
    display: () => ThunderSDK.isPermitted("accessControlPolicies", "create"),
  }),

  // CRUD modules (users, roles, policies, plans) show only with their own
  // get/create permission: core's router checks it.
  plans: { merge: true, name: "Plans", icon: IconReceipt2 },
  // Who is subscribed to which plan (admins); "Billing" read as their own bills.
  billingAdmin: {
    name: "Subscriptions",
    // Not "billing": Configuration → Billing owns that segment in breadcrumbs.
    path: "subscriptions",
    group: "Admin",
    icon: IconReportMoney,
    display: () => ThunderSDK.isPermitted("billingAdmin", "subscriptions"),
    Component: BillingAdmin,
  },
  // Card top-ups across tenants: Settle/Abandon, refunds and disputes (15d).
  paymentsAdmin: {
    name: "Payments",
    path: "payments",
    group: "Admin",
    icon: IconCash,
    display: () => ThunderSDK.isPermitted("paymentsAdmin", "topups"),
    Component: PaymentsAdmin,
  },
  // Oversight of the market (PLAN §30.2): disputes, reverts, reports.
  rentalsAdmin: {
    name: "Rentals",
    path: "rentals",
    group: "Admin",
    icon: IconServerBolt,
    display: () => ThunderSDK.isPermitted("rentalsAdmin", "listDisputes"),
    Component: RentalsAdmin,
  },
  // Disputes and abuse reports (PLAN §30.9, §30.10): queues, and their
  // history to look back at; each opens its review page.
  disputes: {
    name: "Disputes",
    path: "disputes",
    group: "Admin",
    icon: IconScale,
    display: () => ThunderSDK.isPermitted("rentalsAdmin", "listDisputes"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: DisputesPage },
      { path: ":id", display: false, Component: DisputeReview },
    ],
  },
  abuseReports: {
    name: "Abuse reports",
    path: "abuseReports",
    group: "Admin",
    icon: IconFlag,
    display: () => ThunderSDK.isPermitted("rentalsAdmin", "listReports"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: ReportsPage },
      { path: ":id", display: false, Component: ReportReview },
    ],
  },
  // The customer's rentals live on the Servers page.
  rentals: { display: false },
  // Built-in templates are edited on their Templates page.
  templatesAdmin: { display: false },
  // Machines for rent (PLAN §30.4), beside Servers.
  market: {
    name: "Market",
    path: "market",
    group: "Infrastructure",
    icon: IconBuildingStore,
    priority: 0.5,
    display: () => ThunderSDK.isPermitted("market", "machines"),
    Component: Market,
  },
  // A machine's rental settings live on its page.
  hosting: { display: false },
  // What the workspace's machines earn (PLAN §30.7).
  earnings: {
    name: "Earnings",
    path: "earnings",
    group: "Configuration",
    icon: IconCoin,
    priority: 12,
    display: () => ThunderSDK.isPermitted("earnings", "summary"),
    Component: Earnings,
  },
  // What platform admins changed (PLAN §35.7); never in a customer's log.
  auditAdmin: {
    name: "Audit log",
    path: "auditLog",
    group: "Admin",
    icon: IconListSearch,
    display: () => ThunderSDK.isPermitted("auditAdmin", "list"),
    Component: () => <AuditLog admin />,
  },
  controlPlane: {
    name: "Control plane",
    path: "controlPlane",
    group: "Admin",
    icon: IconActivity,
    display: () => ThunderSDK.isPermitted("controlPlane", "overview"),
    Component: ControlPlane,
  },
  // Members and their access (PLAN §32.9): the owner and team leads.
  access: {
    name: "Members",
    path: "members",
    group: "Configuration",
    icon: IconUsers,
    priority: 5,
    display: () => ThunderSDK.isPermitted("access", "members"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: Members },
      { path: ":id", display: false, Component: Member },
    ],
  },
  // Every member sees plan & usage; only the owner changes it.
  billing: {
    name: "Plan & usage",
    path: "plan",
    group: "Configuration",
    icon: IconCreditCard,
    priority: 10,
    display: () => ThunderSDK.isPermitted("billing", "get"),
    Component: Billing,
  },
  // Balance, cards, Add funds and transactions (PLAN §25, Phase 15b).
  payments: {
    name: "Billing",
    path: "billing",
    group: "Configuration",
    icon: IconWallet,
    priority: 11,
    display: () => ThunderSDK.isPermitted("payments", "summary"),
    Component: Payments,
  },
  // Billing shows the wallet (balance and transactions) instead.
  wallet: { display: false },

  // Reached through the built-in wallet page, not navigation.
  wallets: { merge: true, display: false },
  walletLedgers: { merge: true, display: false },
  // Admin → Payments lists top-ups with Settle and Abandon instead.
  walletTopups: { merge: true, display: false },

  servers: { merge: true, name: "Servers", priority: 0 },
  // Groups are folders on the Servers page, not a page of their own.
  serverGroups: { merge: true, display: false },

  // A custom page: the backend router is not a createCRUD, so nothing is generated.
  variables: {
    name: "Variables",
    path: "variables",
    group: "Configuration",
    icon: IconBraces,
    Component: Variables,
    display: () => ThunderSDK.isPermitted("variables", "list"),
  },

  // PLAN §15.2 Applications group.
  projects: {
    name: "Projects",
    path: "projects",
    group: "Applications",
    icon: IconRocket,
    priority: 0,
    display: () => ThunderSDK.isPermitted("projects", "list"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: Projects },
      { path: "new", display: false, Component: NewProject },
      { path: ":id", display: false, Component: ProjectDetail },
    ],
  },
  // A public address for a port on your own computer (PLAN §38).
  tunnels: {
    name: "Tunnels",
    path: "tunnels",
    group: "Applications",
    icon: IconWorldShare,
    priority: 2,
    display: () => ThunderSDK.isPermitted("tunnels", "list"),
    Component: Tunnels,
  },
  // Groups are folders on the Projects page, not a page of their own.
  projectGroups: {
    merge: true,
    name: "Groups",
    icon: IconFolders,
    priority: 1,
    display: false,
  },
  networks: {
    name: "Private network",
    path: "network",
    group: "Infrastructure",
    icon: IconNetwork,
    priority: 1,
    // The owner's alone since access per server and project (PLAN §32.2).
    display: () => isOwnerNow() && ThunderSDK.isPermitted("networks", "get"),
    Component: Network,
  },
  registries: {
    name: "Registries",
    path: "registries",
    group: "Infrastructure",
    icon: IconBox,
    priority: 2,
    display: () => ThunderSDK.isPermitted("registries", "list"),
    Component: Registries,
  },

  // A user's own cloud accounts (PLAN §33.2), shown when a plan includes them.
  clouds: {
    name: "Clouds",
    path: "clouds",
    group: "Infrastructure",
    icon: IconCloud,
    priority: 4,
    display: () => ThunderSDK.isPermitted("clouds", "list"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: Clouds },
      { path: ":id", display: false, Component: CloudConnection },
    ],
  },
  // Machines are on the Servers pages; no page of their own.
  cloudMachines: { display: false },
  // The MCP server (PLAN §34.6): connect an assistant, see what it did.
  mcp: {
    name: "AI access",
    path: "ai-access",
    group: "Configuration",
    icon: IconSparkles,
    priority: 6,
    display: () => ThunderSDK.isPermitted("mcp", "call"),
    Component: AiAccess,
  },
  storages: {
    name: "Storage",
    path: "storage",
    group: "Infrastructure",
    icon: IconBucket,
    priority: 3,
    display: () => ThunderSDK.isPermitted("storages", "list"),
    Component: Storage,
  },

  // Custom pages (PLAN §15.2 Build group); GitHub redirects back to build/gitIntegrations.
  templates: {
    name: "Templates",
    path: "templates",
    group: "Build",
    icon: IconTemplate,
    display: () => ThunderSDK.isPermitted("templates", "list"),
    Component: () => <Outlet />,
    children: [
      { index: true, display: false, Component: Templates },
      { path: ":id", display: false, Component: TemplateDetail },
    ],
  },
  gitIntegrations: {
    name: "GitHub",
    path: "gitIntegrations",
    group: "Build",
    icon: IconBrandGithub,
    display: () => ThunderSDK.isPermitted("gitIntegrations", "list"),
    Component: GitHub,
  },
  // PLAN §16 Phase 8 Monitoring group.
  alertRules: {
    name: "Alert rules",
    path: "alertRules",
    group: "Monitoring",
    icon: IconBell,
    priority: 0,
    display: () => isOwnerNow() && ThunderSDK.isPermitted("alertRules", "list"),
    Component: AlertRules,
  },
  // Uptime and status widgets (PLAN §39.5): the plan's Alerts.
  uptime: {
    name: "Uptime",
    path: "uptime",
    group: "Monitoring",
    icon: IconActivityHeartbeat,
    priority: -1,
    display: () => ThunderSDK.isPermitted("uptime", "list"),
    Component: Uptime,
  },
  alertEvents: {
    name: "Alert history",
    path: "alertEvents",
    group: "Monitoring",
    icon: IconHistory,
    priority: 1,
    display: () => ThunderSDK.isPermitted("alertEvents", "list"),
    Component: AlertHistory,
  },

  // Who did what (PLAN §35.9): everyone, narrowed to their own but the owner.
  auditEvents: {
    name: "Audit log",
    path: "auditEvents",
    group: "Monitoring",
    icon: IconListSearch,
    priority: 2,
    display: () => ThunderSDK.isPermitted("auditEvents", "list"),
    Component: AuditLog,
  },

  // GitHub's callbacks; nothing to show in the dashboard.
  githubHooks: { display: false },

  Applications: { merge: true, priority: 5 },
  Infrastructure: { merge: true, priority: 10 },
  Monitoring: { merge: true, priority: 12 },
  Build: { merge: true, priority: 15 },
  Configuration: { merge: true, priority: 20 },
  Admin: { merge: true, priority: 90 },
}
