"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditAdminModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const auditAdminModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        list(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("auditAdmin", "list");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("auditAdmin/api/");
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
        exportCsv(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("auditAdmin", "exportCsv");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("auditAdmin/api/export");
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
    methods.list.__scope = "auditAdmin";
    methods.exportCsv.__scope = "auditAdmin";
    sdk["_moduleGroup"].set(methods, "Admin");
    return methods;
};
exports.auditAdminModule = auditAdminModule;
