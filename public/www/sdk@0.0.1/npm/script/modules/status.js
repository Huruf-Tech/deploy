"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.statusModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const statusModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        embed(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("status", "embed");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("status/embed/:token");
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
        json(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("status", "json");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("status/json/:token");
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
    methods.embed.__scope = "status";
    methods.json.__scope = "status";
    return methods;
};
exports.statusModule = statusModule;
