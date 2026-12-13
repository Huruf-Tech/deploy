"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.uptimeModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const uptimeModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        list(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("uptime", "list");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("uptime/api/");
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
                sdk.checkPermission("uptime", "get");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("uptime/api/:id");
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
    methods.list.__scope = "uptime";
    methods.get.__scope = "uptime";
    sdk["_moduleGroup"].set(methods, "Monitoring");
    return methods;
};
exports.uptimeModule = uptimeModule;
