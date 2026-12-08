"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.templatesAdminModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const templatesAdminModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        saveSystemVersion(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("templatesAdmin", "saveSystemVersion");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("templatesAdmin/api/:id/versions");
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
    methods.saveSystemVersion.__scope = "templatesAdmin";
    sdk["_moduleGroup"].set(methods, "Admin");
    return methods;
};
exports.templatesAdminModule = templatesAdminModule;
