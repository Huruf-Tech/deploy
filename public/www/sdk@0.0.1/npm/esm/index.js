var _a;
/**
 * Copyright © Huruf Tech 2026
 *
 * This is a generated file. Do not edit the contents of this file!
 */
import "./_dnt.polyfills.js";
import { BaseSDK } from "./base.js";
import { domainsModule } from "./modules/domains.js";
import { projectGroupsModule } from "./modules/projectGroups.js";
import { projectsModule } from "./modules/projects.js";
import { billingModule } from "./modules/billing.js";
import { billingAdminModule } from "./modules/billingAdmin.js";
import { earningsModule } from "./modules/earnings.js";
import { hostingModule } from "./modules/hosting.js";
import { marketModule } from "./modules/market.js";
import { paymentsModule } from "./modules/payments.js";
import { paymentsAdminModule } from "./modules/paymentsAdmin.js";
import { plansModule } from "./modules/plans.js";
import { rentalsModule } from "./modules/rentals.js";
import { rentalsAdminModule } from "./modules/rentalsAdmin.js";
import { aiModule } from "./modules/ai.js";
import { gitIntegrationsModule } from "./modules/gitIntegrations.js";
import { githubHooksModule } from "./modules/githubHooks.js";
import { templatesModule } from "./modules/templates.js";
import { templatesAdminModule } from "./modules/templatesAdmin.js";
import { variablesModule } from "./modules/variables.js";
import { homeModule } from "./modules/home.js";
import { indexModule } from "./modules/index.js";
import { agentsModule } from "./modules/agents.js";
import { cloudMachinesModule } from "./modules/cloudMachines.js";
import { cloudsModule } from "./modules/clouds.js";
import { networksModule } from "./modules/networks.js";
import { registriesModule } from "./modules/registries.js";
import { serverGroupsModule } from "./modules/serverGroups.js";
import { serversModule } from "./modules/servers.js";
import { storagesModule } from "./modules/storages.js";
import { streamsModule } from "./modules/streams.js";
import { ingressModule } from "./modules/ingress.js";
import { mcpModule } from "./modules/mcp.js";
import { alertEventsModule } from "./modules/alertEvents.js";
import { alertRulesModule } from "./modules/alertRules.js";
import { auditAdminModule } from "./modules/auditAdmin.js";
import { auditEventsModule } from "./modules/auditEvents.js";
import { controlPlaneModule } from "./modules/controlPlane.js";
import { statusModule } from "./modules/status.js";
import { statusWidgetsModule } from "./modules/statusWidgets.js";
import { uptimeModule } from "./modules/uptime.js";
import { accessModule } from "./modules/access.js";
import { securityModule } from "./modules/security.js";
import { tunnelsModule } from "./modules/tunnels.js";
import { wellKnownModule } from "./modules/.well-known.js";
import { accessControlModule } from "./modules/accessControl.js";
import { accessControlPoliciesModule } from "./modules/accessControlPolicies.js";
import { apiKeysModule } from "./modules/apiKeys.js";
import { authModule } from "./modules/auth.js";
import { deletionRequestsModule } from "./modules/deletionRequests.js";
import { envsModule } from "./modules/envs.js";
import { imageKitModule } from "./modules/imagekit.js";
import { meModule } from "./modules/me.js";
import { oauthModule } from "./modules/oauth.js";
import { oauthClientsModule } from "./modules/oauthClients.js";
import { tenantInvitesModule } from "./modules/tenantInvites.js";
import { tenantMembersModule } from "./modules/tenantMembers.js";
import { tenantMembershipsModule } from "./modules/tenantMemberships.js";
import { tenantsModule } from "./modules/tenants.js";
import { usersModule } from "./modules/users.js";
import { walletLedgersModule } from "./modules/walletLedgers.js";
import { walletTopupsModule } from "./modules/walletTopups.js";
import { walletsModule } from "./modules/wallets.js";
import { essentialsEntry } from "./plugins/essentials/entry.js";
export class ThunderSDK extends BaseSDK {
    static getModuleNames() {
        return this._moduleNames;
    }
    static getModule(name) {
        if (!this.getModuleNames().includes(name)) {
            throw new Error(`Module not found: ${name}`);
        }
        return this[name];
    }
    static hasModule(name) {
        return this.getModuleNames().includes(name);
    }
    static getMetadata(module) {
        if (typeof module === "object") {
            return this._moduleMetadata.get(module);
        }
        return this._moduleMetadata.get(this.getModule(module));
    }
    static hasMetadata(module) {
        try {
            if (typeof module === "object") {
                return this._moduleMetadata.has(module);
            }
            return this._moduleMetadata.has(this.getModule(module));
        }
        catch {
            return false;
        }
    }
    static getGroup(module) {
        if (typeof module === "object") {
            return this._moduleGroup.get(module);
        }
        return this._moduleGroup.get(this.getModule(module));
    }
    static hasGroup(module) {
        try {
            if (typeof module === "object") {
                return this._moduleGroup.has(module);
            }
            if (!this.hasModule(module)) {
                return [...this._moduleGroup.values()].includes(module);
            }
            return this._moduleGroup.has(this.getModule(module));
        }
        catch {
            return false;
        }
    }
    static listActions(moduleName) {
        const actions = (() => {
            if (this._actionsList)
                return this._actionsList;
            const unpackModules = [];
            this.getModuleNames().forEach((name) => {
                Object.entries(this.getModule(name)).forEach(([action, fn]) => {
                    if (typeof fn === "function")
                        unpackModules.push(`${name}.${action}`);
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
_a = ThunderSDK;
Object.defineProperty(ThunderSDK, "_moduleNames", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: [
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
    ]
});
Object.defineProperty(ThunderSDK, "domains", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: domainsModule(_a)
});
Object.defineProperty(ThunderSDK, "projectGroups", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: projectGroupsModule(_a)
});
Object.defineProperty(ThunderSDK, "projects", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: projectsModule(_a)
});
Object.defineProperty(ThunderSDK, "billing", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: billingModule(_a)
});
Object.defineProperty(ThunderSDK, "billingAdmin", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: billingAdminModule(_a)
});
Object.defineProperty(ThunderSDK, "earnings", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: earningsModule(_a)
});
Object.defineProperty(ThunderSDK, "hosting", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: hostingModule(_a)
});
Object.defineProperty(ThunderSDK, "market", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: marketModule(_a)
});
Object.defineProperty(ThunderSDK, "payments", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: paymentsModule(_a)
});
Object.defineProperty(ThunderSDK, "paymentsAdmin", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: paymentsAdminModule(_a)
});
Object.defineProperty(ThunderSDK, "plans", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: plansModule(_a)
});
Object.defineProperty(ThunderSDK, "rentals", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: rentalsModule(_a)
});
Object.defineProperty(ThunderSDK, "rentalsAdmin", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: rentalsAdminModule(_a)
});
Object.defineProperty(ThunderSDK, "ai", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: aiModule(_a)
});
Object.defineProperty(ThunderSDK, "gitIntegrations", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: gitIntegrationsModule(_a)
});
Object.defineProperty(ThunderSDK, "githubHooks", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: githubHooksModule(_a)
});
Object.defineProperty(ThunderSDK, "templates", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: templatesModule(_a)
});
Object.defineProperty(ThunderSDK, "templatesAdmin", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: templatesAdminModule(_a)
});
Object.defineProperty(ThunderSDK, "variables", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: variablesModule(_a)
});
Object.defineProperty(ThunderSDK, "home", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: homeModule(_a)
});
Object.defineProperty(ThunderSDK, "index", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: indexModule(_a)
});
Object.defineProperty(ThunderSDK, "agents", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: agentsModule(_a)
});
Object.defineProperty(ThunderSDK, "cloudMachines", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: cloudMachinesModule(_a)
});
Object.defineProperty(ThunderSDK, "clouds", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: cloudsModule(_a)
});
Object.defineProperty(ThunderSDK, "networks", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: networksModule(_a)
});
Object.defineProperty(ThunderSDK, "registries", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: registriesModule(_a)
});
Object.defineProperty(ThunderSDK, "serverGroups", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: serverGroupsModule(_a)
});
Object.defineProperty(ThunderSDK, "servers", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: serversModule(_a)
});
Object.defineProperty(ThunderSDK, "storages", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: storagesModule(_a)
});
Object.defineProperty(ThunderSDK, "streams", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: streamsModule(_a)
});
Object.defineProperty(ThunderSDK, "ingress", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: ingressModule(_a)
});
Object.defineProperty(ThunderSDK, "mcp", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: mcpModule(_a)
});
Object.defineProperty(ThunderSDK, "alertEvents", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: alertEventsModule(_a)
});
Object.defineProperty(ThunderSDK, "alertRules", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: alertRulesModule(_a)
});
Object.defineProperty(ThunderSDK, "auditAdmin", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: auditAdminModule(_a)
});
Object.defineProperty(ThunderSDK, "auditEvents", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: auditEventsModule(_a)
});
Object.defineProperty(ThunderSDK, "controlPlane", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: controlPlaneModule(_a)
});
Object.defineProperty(ThunderSDK, "status", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: statusModule(_a)
});
Object.defineProperty(ThunderSDK, "statusWidgets", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: statusWidgetsModule(_a)
});
Object.defineProperty(ThunderSDK, "uptime", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: uptimeModule(_a)
});
Object.defineProperty(ThunderSDK, "access", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: accessModule(_a)
});
Object.defineProperty(ThunderSDK, "security", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: securityModule(_a)
});
Object.defineProperty(ThunderSDK, "tunnels", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: tunnelsModule(_a)
});
Object.defineProperty(ThunderSDK, "wellKnown", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: wellKnownModule(_a)
});
Object.defineProperty(ThunderSDK, "accessControl", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: accessControlModule(_a)
});
Object.defineProperty(ThunderSDK, "accessControlPolicies", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: accessControlPoliciesModule(_a)
});
Object.defineProperty(ThunderSDK, "apiKeys", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: apiKeysModule(_a)
});
Object.defineProperty(ThunderSDK, "auth", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: authModule(_a)
});
Object.defineProperty(ThunderSDK, "deletionRequests", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: deletionRequestsModule(_a)
});
Object.defineProperty(ThunderSDK, "envs", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: envsModule(_a)
});
Object.defineProperty(ThunderSDK, "imageKit", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: imageKitModule(_a)
});
Object.defineProperty(ThunderSDK, "me", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: meModule(_a)
});
Object.defineProperty(ThunderSDK, "oauth", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: oauthModule(_a)
});
Object.defineProperty(ThunderSDK, "oauthClients", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: oauthClientsModule(_a)
});
Object.defineProperty(ThunderSDK, "tenantInvites", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: tenantInvitesModule(_a)
});
Object.defineProperty(ThunderSDK, "tenantMembers", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: tenantMembersModule(_a)
});
Object.defineProperty(ThunderSDK, "tenantMemberships", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: tenantMembershipsModule(_a)
});
Object.defineProperty(ThunderSDK, "tenants", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: tenantsModule(_a)
});
Object.defineProperty(ThunderSDK, "users", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: usersModule(_a)
});
Object.defineProperty(ThunderSDK, "walletLedgers", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: walletLedgersModule(_a)
});
Object.defineProperty(ThunderSDK, "walletTopups", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: walletTopupsModule(_a)
});
Object.defineProperty(ThunderSDK, "wallets", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: walletsModule(_a)
});
Object.defineProperty(ThunderSDK, "plugins", {
    enumerable: true,
    configurable: true,
    writable: true,
    value: {
        essentials: essentialsEntry,
    }
});
