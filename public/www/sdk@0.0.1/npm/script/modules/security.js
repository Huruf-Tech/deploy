"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.securityModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const securityModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        state(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "state");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("security/api/state");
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
        setAttack(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "setAttack");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("security/api/attackMode");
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
        passkeyOptions(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "passkeyOptions");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("security/api/stepUp/passkey/options");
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
        confirmPasskey(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "confirmPasskey");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("security/api/stepUp/passkey");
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
        confirm(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "confirm");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("security/api/stepUp");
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
        unlockServerShell(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("security", "unlockServerShell");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("security/api/shellUnlock");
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
    methods.state.__scope = "security";
    methods.setAttack.__scope = "security";
    methods.passkeyOptions.__scope = "security";
    methods.confirmPasskey.__scope = "security";
    methods.confirm.__scope = "security";
    methods.unlockServerShell.__scope = "security";
    sdk["_moduleGroup"].set(methods, "Security");
    return methods;
};
exports.securityModule = securityModule;
