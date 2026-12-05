"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cloudMachinesModule = void 0;
const path_to_regexp_1 = require("path-to-regexp");
const cloudMachinesModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        connections(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "connections");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/connections");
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
        launch(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "launch");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/launch");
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
        launchStatus(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "launchStatus");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/launch/:id");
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
        abandon(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "abandon");
                const method = "delete";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/launch/:id");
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
        launchOutput(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "launchOutput");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/launch/:id/console");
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
        machine(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "machine");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id");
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
        power(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "power");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/power");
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
        keepOn(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "keepOn");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/keepRunning");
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
        powerSchedule(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "powerSchedule");
                const method = "put";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/schedule");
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
        resize(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "resize");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/resize");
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
        growDisk(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "growDisk");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/disk");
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
        unlink(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "unlink");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/unlink");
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
        terminate(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "terminate");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/servers/:id/terminate");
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
        instances(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "instances");
                const method = "get";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/instances");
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
        link(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "link");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/link");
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
        installRemotely(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("cloudMachines", "installRemotely");
                const method = "post";
                const toPath = (0, path_to_regexp_1.compile)("cloudMachines/api/installWithSsm");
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
    methods.connections.__scope = "cloudMachines";
    methods.launch.__scope = "cloudMachines";
    methods.launchStatus.__scope = "cloudMachines";
    methods.abandon.__scope = "cloudMachines";
    methods.launchOutput.__scope = "cloudMachines";
    methods.machine.__scope = "cloudMachines";
    methods.power.__scope = "cloudMachines";
    methods.keepOn.__scope = "cloudMachines";
    methods.powerSchedule.__scope = "cloudMachines";
    methods.resize.__scope = "cloudMachines";
    methods.growDisk.__scope = "cloudMachines";
    methods.unlink.__scope = "cloudMachines";
    methods.terminate.__scope = "cloudMachines";
    methods.instances.__scope = "cloudMachines";
    methods.link.__scope = "cloudMachines";
    methods.installRemotely.__scope = "cloudMachines";
    sdk["_moduleGroup"].set(methods, "Infrastructure");
    return methods;
};
exports.cloudMachinesModule = cloudMachinesModule;
