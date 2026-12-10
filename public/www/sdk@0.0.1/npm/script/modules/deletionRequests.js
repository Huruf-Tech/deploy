"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deletionRequestsModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const deletionRequestsModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        cancel(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("deletionRequests", "cancel");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/cancel");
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
        restore(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("deletionRequests", "restore");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/:id/restore");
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
        expedite(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("deletionRequests", "expedite");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/:id/expedite");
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
        retry(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("deletionRequests", "retry");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/:id/retry");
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
        process(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("deletionRequests", "process");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/process");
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
                sdk.checkPermission("deletionRequests", "count");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api/count");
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
                sdk.checkPermission("deletionRequests", "get");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("deletionRequests/api{/:id}");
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
    methods.cancel.__scope = "deletionRequests";
    methods.restore.__scope = "deletionRequests";
    methods.expedite.__scope = "deletionRequests";
    methods.retry.__scope = "deletionRequests";
    methods.process.__scope = "deletionRequests";
    methods.count.__scope = "deletionRequests";
    methods.get.__scope = "deletionRequests";
    sdk["_moduleGroup"].set(methods, "Admin");
    sdk["_moduleMetadata"].set(methods, { "crud": { "schema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "properties": { "kind": { "type": "string", "enum": ["user", "tenant"], "canFilter": true, "label": "Kind" }, "target": { "tsType": "string", "canFilter": true, "label": "Target" }, "email": { "type": ["string", "null"] }, "emailHash": { "type": ["string", "null"] }, "targetLabel": { "type": ["string", "null"] }, "requestedBy": { "anyOf": [{ "tsType": "string" }, { "type": "null" }] }, "requestedByType": { "type": "string", "enum": ["self", "admin", "system"] }, "reason": { "anyOf": [{ "type": "string", "maxLength": 1000 }, { "type": "null" }] }, "status": { "type": "string", "enum": ["grace", "final", "purging", "completed", "cancelled"], "canFilter": true, "label": "Status" }, "cancelToken": { "type": ["string", "null"] }, "graceEndsAt": { "canFilter": true, "label": "Grace Ends At", "type": "string", "format": "date-time" }, "purgeAt": { "canFilter": true, "label": "Purge At", "type": "string", "format": "date-time" }, "steps": { "default": [], "type": "array", "items": { "type": "object", "properties": { "handler": { "type": "string" }, "stage": { "type": "string", "enum": ["purge", "after"] }, "status": { "type": "string", "enum": ["pending", "done", "failed"] }, "attempts": { "default": 0, "type": "number" }, "error": { "type": ["string", "null"] }, "updatedAt": { "type": "string", "format": "date-time" } }, "required": ["handler", "stage", "status", "attempts", "updatedAt"], "additionalProperties": false } }, "claimedAt": { "anyOf": [{ "type": "string", "format": "date-time" }, { "type": "null" }] }, "lastError": { "type": ["string", "null"] }, "finalizedAt": { "anyOf": [{ "type": "string", "format": "date-time" }, { "type": "null" }] }, "completedAt": { "anyOf": [{ "type": "string", "format": "date-time" }, { "type": "null" }] }, "cancelledAt": { "anyOf": [{ "type": "string", "format": "date-time" }, { "type": "null" }] }, "cancelledBy": { "anyOf": [{ "tsType": "string" }, { "type": "null" }] }, "recordPurgeAt": { "anyOf": [{ "type": "string", "format": "date-time" }, { "type": "null" }] }, "createdAt": { "default": "2026-12-10T13:45:44.479Z", "type": "string", "format": "date-time" }, "updatedAt": { "default": "2026-12-10T13:45:44.479Z", "type": "string", "format": "date-time" } }, "required": ["kind", "target", "requestedByType", "status", "graceEndsAt", "purgeAt", "steps", "createdAt", "updatedAt"], "additionalProperties": false } } });
    return methods;
};
exports.deletionRequestsModule = deletionRequestsModule;
