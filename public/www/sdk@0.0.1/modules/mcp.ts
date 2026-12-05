import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

export type call$body = unknown;
export type call$return = unknown;

export const mcpModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        call$body: call$body,
        call$return: call$return,
    };

    const methods = {
        type,
        call(data: {
        params?: undefined,
        query?: undefined,
        body: call$body,
    } & TRequestOptions<call$return>) {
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

            const res = await sdk._axios!.request(requestPayload);

            return res;
        }, data);
    },
        stream(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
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

            const res = await sdk._axios!.request(requestPayload);

            return res;
        }, data);
    },
        end(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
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

            const res = await sdk._axios!.request(requestPayload);

            return res;
        }, data);
    },
    } as const;

    (methods.call as any).__scope = "mcp";
    (methods.stream as any).__scope = "mcp";
    (methods.end as any).__scope = "mcp";

    sdk["_moduleGroup"].set(methods, "AI");


    return methods;
};