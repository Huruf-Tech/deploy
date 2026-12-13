/**
 * Copyright © Huruf Tech 2026
 *
 * This is a generated file. Do not edit the contents of this file!
 */

import { BaseSDK } from "./base.ts";

import { domainsModule } from "./modules/domains.ts";
import { projectGroupsModule } from "./modules/projectGroups.ts";
import { projectsModule } from "./modules/projects.ts";
import { billingModule } from "./modules/billing.ts";
import { billingAdminModule } from "./modules/billingAdmin.ts";
import { earningsModule } from "./modules/earnings.ts";
import { hostingModule } from "./modules/hosting.ts";
import { marketModule } from "./modules/market.ts";
import { paymentsModule } from "./modules/payments.ts";
import { paymentsAdminModule } from "./modules/paymentsAdmin.ts";
import { plansModule } from "./modules/plans.ts";
import { rentalsModule } from "./modules/rentals.ts";
import { rentalsAdminModule } from "./modules/rentalsAdmin.ts";
import { aiModule } from "./modules/ai.ts";
import { gitIntegrationsModule } from "./modules/gitIntegrations.ts";
import { githubHooksModule } from "./modules/githubHooks.ts";
import { templatesModule } from "./modules/templates.ts";
import { templatesAdminModule } from "./modules/templatesAdmin.ts";
import { variablesModule } from "./modules/variables.ts";
import { homeModule } from "./modules/home.ts";
import { indexModule } from "./modules/index.ts";
import { agentsModule } from "./modules/agents.ts";
import { cloudMachinesModule } from "./modules/cloudMachines.ts";
import { cloudsModule } from "./modules/clouds.ts";
import { networksModule } from "./modules/networks.ts";
import { registriesModule } from "./modules/registries.ts";
import { serverGroupsModule } from "./modules/serverGroups.ts";
import { serversModule } from "./modules/servers.ts";
import { storagesModule } from "./modules/storages.ts";
import { streamsModule } from "./modules/streams.ts";
import { ingressModule } from "./modules/ingress.ts";
import { mcpModule } from "./modules/mcp.ts";
import { alertEventsModule } from "./modules/alertEvents.ts";
import { alertRulesModule } from "./modules/alertRules.ts";
import { auditAdminModule } from "./modules/auditAdmin.ts";
import { auditEventsModule } from "./modules/auditEvents.ts";
import { controlPlaneModule } from "./modules/controlPlane.ts";
import { statusModule } from "./modules/status.ts";
import { statusWidgetsModule } from "./modules/statusWidgets.ts";
import { uptimeModule } from "./modules/uptime.ts";
import { accessModule } from "./modules/access.ts";
import { securityModule } from "./modules/security.ts";
import { tunnelsModule } from "./modules/tunnels.ts";
import { wellKnownModule } from "./modules/.well-known.ts";
import { accessControlModule } from "./modules/accessControl.ts";
import { accessControlPoliciesModule } from "./modules/accessControlPolicies.ts";
import { apiKeysModule } from "./modules/apiKeys.ts";
import { authModule } from "./modules/auth.ts";
import { deletionRequestsModule } from "./modules/deletionRequests.ts";
import { envsModule } from "./modules/envs.ts";
import { imageKitModule } from "./modules/imagekit.ts";
import { meModule } from "./modules/me.ts";
import { oauthModule } from "./modules/oauth.ts";
import { oauthClientsModule } from "./modules/oauthClients.ts";
import { tenantInvitesModule } from "./modules/tenantInvites.ts";
import { tenantMembersModule } from "./modules/tenantMembers.ts";
import { tenantMembershipsModule } from "./modules/tenantMemberships.ts";
import { tenantsModule } from "./modules/tenants.ts";
import { usersModule } from "./modules/users.ts";
import { walletLedgersModule } from "./modules/walletLedgers.ts";
import { walletTopupsModule } from "./modules/walletTopups.ts";
import { walletsModule } from "./modules/wallets.ts";

import { essentialsEntry } from "./plugins/essentials/entry.ts";

export class ThunderSDK extends BaseSDK {
    protected static _actionsList?: string[];
    protected static _moduleNames = [
        "domains",
        "projectGroups",
        "projects",
        "billing",
        "billingAdmin",
        "earnings",
        "hosting",
        "market",
        "payments",
        "paymentsAdmin",
        "plans",
        "rentals",
        "rentalsAdmin",
        "ai",
        "gitIntegrations",
        "githubHooks",
        "templates",
        "templatesAdmin",
        "variables",
        "home",
        "index",
        "agents",
        "cloudMachines",
        "clouds",
        "networks",
        "registries",
        "serverGroups",
        "servers",
        "storages",
        "streams",
        "ingress",
        "mcp",
        "alertEvents",
        "alertRules",
        "auditAdmin",
        "auditEvents",
        "controlPlane",
        "status",
        "statusWidgets",
        "uptime",
        "access",
        "security",
        "tunnels",
        "wellKnown",
        "accessControl",
        "accessControlPolicies",
        "apiKeys",
        "auth",
        "deletionRequests",
        "envs",
        "imageKit",
        "me",
        "oauth",
        "oauthClients",
        "tenantInvites",
        "tenantMembers",
        "tenantMemberships",
        "tenants",
        "users",
        "walletLedgers",
        "walletTopups",
        "wallets",
    ];
    
    static domains: ReturnType<typeof domainsModule> = domainsModule(this);
    static projectGroups: ReturnType<typeof projectGroupsModule> = projectGroupsModule(this);
    static projects: ReturnType<typeof projectsModule> = projectsModule(this);
    static billing: ReturnType<typeof billingModule> = billingModule(this);
    static billingAdmin: ReturnType<typeof billingAdminModule> = billingAdminModule(this);
    static earnings: ReturnType<typeof earningsModule> = earningsModule(this);
    static hosting: ReturnType<typeof hostingModule> = hostingModule(this);
    static market: ReturnType<typeof marketModule> = marketModule(this);
    static payments: ReturnType<typeof paymentsModule> = paymentsModule(this);
    static paymentsAdmin: ReturnType<typeof paymentsAdminModule> = paymentsAdminModule(this);
    static plans: ReturnType<typeof plansModule> = plansModule(this);
    static rentals: ReturnType<typeof rentalsModule> = rentalsModule(this);
    static rentalsAdmin: ReturnType<typeof rentalsAdminModule> = rentalsAdminModule(this);
    static ai: ReturnType<typeof aiModule> = aiModule(this);
    static gitIntegrations: ReturnType<typeof gitIntegrationsModule> = gitIntegrationsModule(this);
    static githubHooks: ReturnType<typeof githubHooksModule> = githubHooksModule(this);
    static templates: ReturnType<typeof templatesModule> = templatesModule(this);
    static templatesAdmin: ReturnType<typeof templatesAdminModule> = templatesAdminModule(this);
    static variables: ReturnType<typeof variablesModule> = variablesModule(this);
    static home: ReturnType<typeof homeModule> = homeModule(this);
    static index: ReturnType<typeof indexModule> = indexModule(this);
    static agents: ReturnType<typeof agentsModule> = agentsModule(this);
    static cloudMachines: ReturnType<typeof cloudMachinesModule> = cloudMachinesModule(this);
    static clouds: ReturnType<typeof cloudsModule> = cloudsModule(this);
    static networks: ReturnType<typeof networksModule> = networksModule(this);
    static registries: ReturnType<typeof registriesModule> = registriesModule(this);
    static serverGroups: ReturnType<typeof serverGroupsModule> = serverGroupsModule(this);
    static servers: ReturnType<typeof serversModule> = serversModule(this);
    static storages: ReturnType<typeof storagesModule> = storagesModule(this);
    static streams: ReturnType<typeof streamsModule> = streamsModule(this);
    static ingress: ReturnType<typeof ingressModule> = ingressModule(this);
    static mcp: ReturnType<typeof mcpModule> = mcpModule(this);
    static alertEvents: ReturnType<typeof alertEventsModule> = alertEventsModule(this);
    static alertRules: ReturnType<typeof alertRulesModule> = alertRulesModule(this);
    static auditAdmin: ReturnType<typeof auditAdminModule> = auditAdminModule(this);
    static auditEvents: ReturnType<typeof auditEventsModule> = auditEventsModule(this);
    static controlPlane: ReturnType<typeof controlPlaneModule> = controlPlaneModule(this);
    static status: ReturnType<typeof statusModule> = statusModule(this);
    static statusWidgets: ReturnType<typeof statusWidgetsModule> = statusWidgetsModule(this);
    static uptime: ReturnType<typeof uptimeModule> = uptimeModule(this);
    static access: ReturnType<typeof accessModule> = accessModule(this);
    static security: ReturnType<typeof securityModule> = securityModule(this);
    static tunnels: ReturnType<typeof tunnelsModule> = tunnelsModule(this);
    static wellKnown: ReturnType<typeof wellKnownModule> = wellKnownModule(this);
    static accessControl: ReturnType<typeof accessControlModule> = accessControlModule(this);
    static accessControlPolicies: ReturnType<typeof accessControlPoliciesModule> = accessControlPoliciesModule(this);
    static apiKeys: ReturnType<typeof apiKeysModule> = apiKeysModule(this);
    static auth: ReturnType<typeof authModule> = authModule(this);
    static deletionRequests: ReturnType<typeof deletionRequestsModule> = deletionRequestsModule(this);
    static envs: ReturnType<typeof envsModule> = envsModule(this);
    static imageKit: ReturnType<typeof imageKitModule> = imageKitModule(this);
    static me: ReturnType<typeof meModule> = meModule(this);
    static oauth: ReturnType<typeof oauthModule> = oauthModule(this);
    static oauthClients: ReturnType<typeof oauthClientsModule> = oauthClientsModule(this);
    static tenantInvites: ReturnType<typeof tenantInvitesModule> = tenantInvitesModule(this);
    static tenantMembers: ReturnType<typeof tenantMembersModule> = tenantMembersModule(this);
    static tenantMemberships: ReturnType<typeof tenantMembershipsModule> = tenantMembershipsModule(this);
    static tenants: ReturnType<typeof tenantsModule> = tenantsModule(this);
    static users: ReturnType<typeof usersModule> = usersModule(this);
    static walletLedgers: ReturnType<typeof walletLedgersModule> = walletLedgersModule(this);
    static walletTopups: ReturnType<typeof walletTopupsModule> = walletTopupsModule(this);
    static wallets: ReturnType<typeof walletsModule> = walletsModule(this);

    static override plugins = {
        essentials: essentialsEntry,
    }

    static getModuleNames() {
        return this._moduleNames;
    }

    static getModule(name: string) {
        if (!this.getModuleNames().includes(name)) {
            throw new Error(`Module not found: ${name}`);
        }

        return this[name as keyof ThunderSDK] as Record<
            string,
            (data: unknown) => Promise<unknown>
        >;
    }

    static hasModule(name: string) {
        return this.getModuleNames().includes(name);
    }

    static getMetadata(module: object | string) {
        if (typeof module === "object") {
            return this._moduleMetadata.get(module);
        }

        return this._moduleMetadata.get(
            this.getModule(module),
        );
    }

    static hasMetadata(module: object | string) {
        try {
            if (typeof module === "object") {
                return this._moduleMetadata.has(module);
            }

            return this._moduleMetadata.has(
                this.getModule(module),
            );
        } catch {
            return false;
        }
    }

    static getGroup(module: object | string) {
        if (typeof module === "object") {
            return this._moduleGroup.get(module);
        }

        return this._moduleGroup.get(
            this.getModule(module),
        );
    }

    static hasGroup(module: object | string) {
        try {
            if (typeof module === "object") {
                return this._moduleGroup.has(module);
            }

            if(!this.hasModule(module)) {
                return [...this._moduleGroup.values()].includes(module);
            }

            return this._moduleGroup.has(
                this.getModule(module),
            );
        } catch {
            return false;
        }
    }

    static listActions(moduleName?: string) {
        const actions = (() => {
            if (this._actionsList) return this._actionsList;

            const unpackModules: string[] = [];

            this.getModuleNames().forEach((name) => {
                Object.entries(this.getModule(name)).forEach(([action, fn]) => {
                    if (typeof fn === "function") unpackModules.push(`${name}.${action}`);
                });
            });

            return this._actionsList = unpackModules;
        })();

        if (moduleName) {
            return actions.filter((action) => action.startsWith(`${moduleName}.`));
        }

        return actions;
    }
}
