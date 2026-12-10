"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.accessModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const accessModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        me(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "me");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("access/api/me");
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
        members(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "members");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members");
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
        member(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "member");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id");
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
        grantAccess(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "grantAccess");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/grants");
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
        revokeAccess(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "revokeAccess");
                const method = "delete";
                const toPath = (0, path_to_regexp_1.compile)("access/api/grants/:id");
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
        setWorkingHours(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "setWorkingHours");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/schedule");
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
        allowOutsideHours(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "allowOutsideHours");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/allowNow");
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
        setSharedVariableAccess(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "setSharedVariableAccess");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/sharedVariables");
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
        setTunnelAccess(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "setTunnelAccess");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/tunnels");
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
        setTeamTunnelAccess(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("access", "setTeamTunnelAccess");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("access/api/members/:id/teamTunnels");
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
    methods.me.__scope = "access";
    methods.members.__scope = "access";
    methods.member.__scope = "access";
    methods.grantAccess.__scope = "access";
    methods.revokeAccess.__scope = "access";
    methods.setWorkingHours.__scope = "access";
    methods.allowOutsideHours.__scope = "access";
    methods.setSharedVariableAccess.__scope = "access";
    methods.setTunnelAccess.__scope = "access";
    methods.setTeamTunnelAccess.__scope = "access";
    return methods;
};
exports.accessModule = accessModule;
