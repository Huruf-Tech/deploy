"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cloudsModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const cloudsModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        list(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "list");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/");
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
        create(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "create");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/");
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
        plan(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "plan");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/plan");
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
        awsTemplate(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "awsTemplate");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/aws/template");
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
                sdk.checkPermission("clouds", "get");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id");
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
                sdk.checkPermission("clouds", "update");
                const method = "patch";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id");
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
                sdk.checkPermission("clouds", "del");
                const method = "delete";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id");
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
        verify(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "verify");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id/verify");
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
        regions(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "regions");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id/regions");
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
        sizes(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "sizes");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id/sizes");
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
        options(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("clouds", "options");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("clouds/api/:id/options");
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
    methods.list.__scope = "clouds";
    methods.create.__scope = "clouds";
    methods.plan.__scope = "clouds";
    methods.awsTemplate.__scope = "clouds";
    methods.get.__scope = "clouds";
    methods.update.__scope = "clouds";
    methods.del.__scope = "clouds";
    methods.verify.__scope = "clouds";
    methods.regions.__scope = "clouds";
    methods.sizes.__scope = "clouds";
    methods.options.__scope = "clouds";
    sdk["_moduleGroup"].set(methods, "Infrastructure");
    return methods;
};
exports.cloudsModule = cloudsModule;
