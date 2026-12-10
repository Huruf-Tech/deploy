"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plansModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const plansModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        create(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("plans", "create");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("plans/api/");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        count(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("plans", "count");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("plans/api/count");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        get(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("plans", "get");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("plans/api{/:id}");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        update(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("plans", "update");
                const method = "patch";
                const toPath = (0, path_to_regexp_1.compile)("plans/api/:id");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        del(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("plans", "del");
                const method = "delete";
                const toPath = (0, path_to_regexp_1.compile)("plans/api/:id");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
    };
    methods.create.__scope = "plans";
    methods.count.__scope = "plans";
    methods.get.__scope = "plans";
    methods.update.__scope = "plans";
    methods.del.__scope = "plans";
    sdk["_moduleGroup"].set(methods, "Admin");
    sdk["_moduleMetadata"].set(methods, { "crud": { "schema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "properties": { "name": { "type": "string", "minLength": 1, "maxLength": 50, "canFilter": true }, "kind": { "default": "workspace", "canFilter": true, "type": "string", "enum": ["workspace", "server"] }, "resources": { "type": "object", "properties": { "vcpu": { "type": "number", "minimum": 0.25, "maximum": 64 }, "memMb": { "type": "integer", "minimum": 256, "maximum": 9007199254740991 }, "diskGb": { "type": "integer", "minimum": 5, "maximum": 9007199254740991 }, "trafficGb": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 } }, "required": ["vcpu", "memMb", "diskGb", "trafficGb"], "additionalProperties": false }, "custom": { "type": "boolean" }, "slug": { "type": "string", "minLength": 1, "maxLength": 50, "pattern": "^[a-z0-9-]+$", "canFilter": true }, "description": { "type": "string", "maxLength": 500 }, "visibility": { "default": "public", "canFilter": true, "type": "string", "enum": ["public", "private"] }, "allowedTenants": { "default": [], "type": "array", "items": { "tsType": "string", "ref": "tenants" } }, "price": { "type": "object", "properties": { "amount": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "currency": { "type": "string", "minLength": 3, "maxLength": 3 }, "interval": { "type": "string", "enum": ["month", "year"] } }, "required": ["amount", "currency", "interval"], "additionalProperties": false }, "limits": { "default": { "servers": 5, "projects": 20, "members": 3, "releasesKept": 5, "variablesPerScope": 200, "deploysPerHour": 30, "concurrentTerminals": 1, "concurrentStreams": 3, "variableApiReadsPerMinute": 60, "templates": 10, "alertRules": 10, "gitIntegrations": 10, "registries": 10, "domains": 3, "aiRequestsPerMonth": 50, "cloudConnections": 3, "cloudMachines": 10, "auditLogDays": 90, "tunnelsPerMember": 3 }, "type": "object", "properties": { "servers": { "default": 5, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "projects": { "default": 20, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "members": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "releasesKept": { "default": 5, "type": "integer", "minimum": 1, "maximum": 9007199254740991 }, "variablesPerScope": { "default": 200, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "deploysPerHour": { "default": 30, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentTerminals": { "default": 1, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentStreams": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "variableApiReadsPerMinute": { "default": 60, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "templates": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "alertRules": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "gitIntegrations": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "registries": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "domains": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "aiRequestsPerMonth": { "default": 50, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudConnections": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudMachines": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "auditLogDays": { "default": 90, "type": "integer", "minimum": 7, "maximum": 400 }, "tunnelsPerMember": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 } }, "required": ["servers", "projects", "members", "releasesKept", "variablesPerScope", "deploysPerHour", "concurrentTerminals", "concurrentStreams", "variableApiReadsPerMinute", "templates", "alertRules", "gitIntegrations", "registries", "domains", "aiRequestsPerMonth", "cloudConnections", "cloudMachines", "auditLogDays", "tunnelsPerMember"], "additionalProperties": false }, "features": { "default": { "blueGreen": true, "autoscale": true, "privateNetwork": true, "backups": true, "aiAssistant": false, "cloudMachines": false, "tunnels": false, "mcp": false, "shell": false, "auditLog": false, "alerts": false, "schedules": false }, "type": "object", "properties": { "blueGreen": { "default": true, "type": "boolean" }, "autoscale": { "default": true, "type": "boolean" }, "privateNetwork": { "default": true, "type": "boolean" }, "backups": { "default": true, "type": "boolean" }, "aiAssistant": { "default": false, "type": "boolean" }, "cloudMachines": { "default": false, "type": "boolean" }, "tunnels": { "default": false, "type": "boolean" }, "mcp": { "default": false, "type": "boolean" }, "shell": { "default": false, "type": "boolean" }, "auditLog": { "default": false, "type": "boolean" }, "alerts": { "default": false, "type": "boolean" }, "schedules": { "default": false, "type": "boolean" } }, "required": ["blueGreen", "autoscale", "privateNetwork", "backups", "aiAssistant", "cloudMachines", "tunnels", "mcp", "shell", "auditLog", "alerts", "schedules"], "additionalProperties": false }, "commission": { "default": 20, "type": "number", "minimum": 0, "maximum": 100 }, "isFree": { "default": false, "canFilter": true, "type": "boolean" }, "active": { "default": true, "canFilter": true, "type": "boolean" }, "sortOrder": { "default": 0, "type": "integer", "minimum": -9007199254740991, "maximum": 9007199254740991 }, "createdAt": { "default": "2026-12-10T12:32:07.348Z", "canFilter": true, "type": "string", "format": "date-time" }, "updatedAt": { "default": "2026-12-10T12:32:07.348Z", "canFilter": true, "type": "string", "format": "date-time" } }, "required": ["name", "kind", "slug", "visibility", "allowedTenants", "price", "limits", "features", "commission", "isFree", "active", "sortOrder", "createdAt", "updatedAt"], "additionalProperties": false }, "insertSchema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "properties": { "name": { "type": "string", "minLength": 1, "maxLength": 50, "canFilter": true }, "kind": { "default": "workspace", "canFilter": true, "type": "string", "enum": ["workspace", "server"] }, "resources": { "type": "object", "properties": { "vcpu": { "type": "number", "minimum": 0.25, "maximum": 64 }, "memMb": { "type": "integer", "minimum": 256, "maximum": 9007199254740991 }, "diskGb": { "type": "integer", "minimum": 5, "maximum": 9007199254740991 }, "trafficGb": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 } }, "required": ["vcpu", "memMb", "diskGb", "trafficGb"] }, "custom": { "type": "boolean" }, "slug": { "type": "string", "minLength": 1, "maxLength": 50, "pattern": "^[a-z0-9-]+$", "canFilter": true }, "description": { "type": "string", "maxLength": 500 }, "visibility": { "default": "public", "canFilter": true, "type": "string", "enum": ["public", "private"] }, "allowedTenants": { "type": "array", "items": { "tsType": "string", "ref": "tenants" } }, "price": { "type": "object", "properties": { "amount": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "currency": { "type": "string", "minLength": 3, "maxLength": 3 }, "interval": { "type": "string", "enum": ["month", "year"] } }, "required": ["amount", "currency", "interval"] }, "limits": { "default": { "servers": 5, "projects": 20, "members": 3, "releasesKept": 5, "variablesPerScope": 200, "deploysPerHour": 30, "concurrentTerminals": 1, "concurrentStreams": 3, "variableApiReadsPerMinute": 60, "templates": 10, "alertRules": 10, "gitIntegrations": 10, "registries": 10, "domains": 3, "aiRequestsPerMonth": 50, "cloudConnections": 3, "cloudMachines": 10, "auditLogDays": 90, "tunnelsPerMember": 3 }, "type": "object", "properties": { "servers": { "default": 5, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "projects": { "default": 20, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "members": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "releasesKept": { "default": 5, "type": "integer", "minimum": 1, "maximum": 9007199254740991 }, "variablesPerScope": { "default": 200, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "deploysPerHour": { "default": 30, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentTerminals": { "default": 1, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentStreams": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "variableApiReadsPerMinute": { "default": 60, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "templates": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "alertRules": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "gitIntegrations": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "registries": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "domains": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "aiRequestsPerMonth": { "default": 50, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudConnections": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudMachines": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "auditLogDays": { "default": 90, "type": "integer", "minimum": 7, "maximum": 400 }, "tunnelsPerMember": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 } } }, "features": { "default": { "blueGreen": true, "autoscale": true, "privateNetwork": true, "backups": true, "aiAssistant": false, "cloudMachines": false, "tunnels": false, "mcp": false, "shell": false, "auditLog": false, "alerts": false, "schedules": false }, "type": "object", "properties": { "blueGreen": { "default": true, "type": "boolean" }, "autoscale": { "default": true, "type": "boolean" }, "privateNetwork": { "default": true, "type": "boolean" }, "backups": { "default": true, "type": "boolean" }, "aiAssistant": { "default": false, "type": "boolean" }, "cloudMachines": { "default": false, "type": "boolean" }, "tunnels": { "default": false, "type": "boolean" }, "mcp": { "default": false, "type": "boolean" }, "shell": { "default": false, "type": "boolean" }, "auditLog": { "default": false, "type": "boolean" }, "alerts": { "default": false, "type": "boolean" }, "schedules": { "default": false, "type": "boolean" } } }, "commission": { "default": 20, "type": "number", "minimum": 0, "maximum": 100 }, "isFree": { "default": false, "canFilter": true, "type": "boolean" }, "active": { "default": true, "canFilter": true, "type": "boolean" }, "sortOrder": { "default": 0, "type": "integer", "minimum": -9007199254740991, "maximum": 9007199254740991 } }, "required": ["name", "slug", "price"] }, "updateSchema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "properties": { "name": { "type": "string", "minLength": 1, "maxLength": 50, "canFilter": true }, "kind": { "type": "string", "enum": ["workspace", "server"] }, "resources": { "type": "object", "properties": { "vcpu": { "type": "number", "minimum": 0.25, "maximum": 64 }, "memMb": { "type": "integer", "minimum": 256, "maximum": 9007199254740991 }, "diskGb": { "type": "integer", "minimum": 5, "maximum": 9007199254740991 }, "trafficGb": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 } }, "required": ["vcpu", "memMb", "diskGb", "trafficGb"] }, "custom": { "type": "boolean" }, "slug": { "type": "string", "minLength": 1, "maxLength": 50, "pattern": "^[a-z0-9-]+$", "canFilter": true }, "description": { "type": "string", "maxLength": 500 }, "visibility": { "type": "string", "enum": ["public", "private"] }, "allowedTenants": { "type": "array", "items": { "tsType": "string", "ref": "tenants" } }, "price": { "type": "object", "properties": { "amount": { "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "currency": { "type": "string", "minLength": 3, "maxLength": 3 }, "interval": { "type": "string", "enum": ["month", "year"] } }, "required": ["amount", "currency", "interval"] }, "limits": { "type": "object", "properties": { "servers": { "default": 5, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "projects": { "default": 20, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "members": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "releasesKept": { "default": 5, "type": "integer", "minimum": 1, "maximum": 9007199254740991 }, "variablesPerScope": { "default": 200, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "deploysPerHour": { "default": 30, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentTerminals": { "default": 1, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "concurrentStreams": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "variableApiReadsPerMinute": { "default": 60, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "templates": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "alertRules": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "gitIntegrations": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "registries": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "domains": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "aiRequestsPerMonth": { "default": 50, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudConnections": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "cloudMachines": { "default": 10, "type": "integer", "minimum": 0, "maximum": 9007199254740991 }, "auditLogDays": { "default": 90, "type": "integer", "minimum": 7, "maximum": 400 }, "tunnelsPerMember": { "default": 3, "type": "integer", "minimum": 0, "maximum": 9007199254740991 } } }, "features": { "type": "object", "properties": { "blueGreen": { "default": true, "type": "boolean" }, "autoscale": { "default": true, "type": "boolean" }, "privateNetwork": { "default": true, "type": "boolean" }, "backups": { "default": true, "type": "boolean" }, "aiAssistant": { "default": false, "type": "boolean" }, "cloudMachines": { "default": false, "type": "boolean" }, "tunnels": { "default": false, "type": "boolean" }, "mcp": { "default": false, "type": "boolean" }, "shell": { "default": false, "type": "boolean" }, "auditLog": { "default": false, "type": "boolean" }, "alerts": { "default": false, "type": "boolean" }, "schedules": { "default": false, "type": "boolean" } } }, "commission": { "type": "number", "minimum": 0, "maximum": 100 }, "isFree": { "type": "boolean" }, "active": { "type": "boolean" }, "sortOrder": { "type": "integer", "minimum": -9007199254740991, "maximum": 9007199254740991 } } } } });
    return methods;
};
exports.plansModule = plansModule;
