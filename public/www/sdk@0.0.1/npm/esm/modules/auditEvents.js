import { compile } from "path-to-regexp";
export const auditEventsModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        list(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("auditEvents", "list");
                const method = "get";
                const toPath = compile("auditEvents/api/");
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
                sdk.checkPermission("auditEvents", "exportCsv");
                const method = "get";
                const toPath = compile("auditEvents/api/export");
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
    methods.list.__scope = "auditEvents";
    methods.exportCsv.__scope = "auditEvents";
    sdk["_moduleGroup"].set(methods, "Monitoring");
    return methods;
};
