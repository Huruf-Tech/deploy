"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.oauthModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const oauthModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        authorize(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "authorize");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("oauth/authorize");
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
        consent(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "consent");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("oauth/consent");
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
        token(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "token");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("oauth/token");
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
        revoke(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "revoke");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("oauth/revoke");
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
        userinfo(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "userinfo");
                const method = "all";
                const toPath = (0, path_to_regexp_1.compile)("oauth/userinfo");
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
        jwks(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "jwks");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("oauth/jwks");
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
    methods.authorize.__scope = "oauth";
    methods.consent.__scope = "oauth";
    methods.token.__scope = "oauth";
    methods.revoke.__scope = "oauth";
    methods.userinfo.__scope = "oauth";
    methods.jwks.__scope = "oauth";
    sdk["_moduleGroup"].set(methods, "OAuth");
    return methods;
};
exports.oauthModule = oauthModule;
