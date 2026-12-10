"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tunnelsModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const tunnelsModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        info(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "info");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/info");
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
        list(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "list");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/");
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
        createTunnelCode(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "createTunnelCode");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/code");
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
        closeTunnelHandler(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "closeTunnelHandler");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/:id/close");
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
        setTunnelPasswordHandler(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "setTunnelPasswordHandler");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/:id/password");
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
        listKeys(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "listKeys");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/keys");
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
        addKey(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "addKey");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/keys");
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
        removeKey(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("tunnels", "removeKey");
                const method = "delete";
                const toPath = (0, path_to_regexp_1.compile)("tunnels/api/keys/:id");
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
    methods.info.__scope = "tunnels";
    methods.list.__scope = "tunnels";
    methods.createTunnelCode.__scope = "tunnels";
    methods.closeTunnelHandler.__scope = "tunnels";
    methods.setTunnelPasswordHandler.__scope = "tunnels";
    methods.listKeys.__scope = "tunnels";
    methods.addKey.__scope = "tunnels";
    methods.removeKey.__scope = "tunnels";
    sdk["_moduleGroup"].set(methods, "Applications");
    return methods;
};
exports.tunnelsModule = tunnelsModule;
