import { compile } from "path-to-regexp";
export const mcpModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        call(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("mcp", "call");
                const method = "post";
                const toPath = compile("mcp/");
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
        stream(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("mcp", "stream");
                const method = "get";
                const toPath = compile("mcp/");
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
        end(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("mcp", "end");
                const method = "delete";
                const toPath = compile("mcp/");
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
    methods.call.__scope = "mcp";
    methods.stream.__scope = "mcp";
    methods.end.__scope = "mcp";
    sdk["_moduleGroup"].set(methods, "AI");
    return methods;
};
