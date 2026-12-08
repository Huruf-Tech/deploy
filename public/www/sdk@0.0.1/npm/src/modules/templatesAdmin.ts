import type { 
    TRequestOptions,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

export type saveSystemVersion$params = {
    id?: string;
};
export type saveSystemVersion$body = {
    dockerfile?: string | undefined;
    compose?: string | undefined;
    inputs?: {
        key: string;
        label: string;
        description?: string | undefined;
        type: "string" | "number" | "boolean" | "select" | "secret" | "file";
        default?: (string | number | boolean) | undefined;
        required?: boolean;
        options?: string[] | undefined;
        generate?: ("password") | undefined;
    }[];
    defaults?: {
        port?: number | undefined;
        healthcheckPath?: string | undefined;
        startCommand?: string | undefined;
        buildCommand?: string | undefined;
        cpuLimit?: number | undefined;
        memLimitMb?: number | undefined;
    };
    cachePaths?: string[];
    changelog?: string | undefined;
};
export type saveSystemVersion$return = {
    version: number;
};

export const templatesAdminModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        saveSystemVersion$params: saveSystemVersion$params,
        saveSystemVersion$body: saveSystemVersion$body,
        saveSystemVersion$return: saveSystemVersion$return,
    };

    const methods = {
        type,
        saveSystemVersion(data: {
        params: saveSystemVersion$params,
        query?: undefined,
        body: saveSystemVersion$body,
    } & TRequestOptions<saveSystemVersion$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("templatesAdmin", "saveSystemVersion");

            const method = "post";
            const toPath = compile("templatesAdmin/api/:id/versions");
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

    (methods.saveSystemVersion as any).__scope = "templatesAdmin";

    sdk["_moduleGroup"].set(methods, "Admin");


    return methods;
};