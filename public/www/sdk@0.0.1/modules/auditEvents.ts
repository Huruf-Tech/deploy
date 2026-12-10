import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

export type list$query = {
    /** A person (the owner's view) */
    user?: string | undefined;
    /** A project, server, connection… and everything that touched it */
    ref?: string | undefined;
    /** Every action of a router, e.g. projects */
    area?: string | undefined;
    action?: string | undefined;
    via?: ("dashboard" | "apiKey" | "oauth" | "mcp" | "ssh") | undefined;
    outcome?: ("done" | "refused" | "failed") | undefined;
    /** The last day, week or month (instead of since) */
    within?: ("24h" | "7d" | "30d") | undefined;
    since?: Date | undefined;
    until?: Date | undefined;
    /** Your own account's entries instead of the workspace's */
    account?: ("true" | "false") | undefined;
    /** The `next` of the previous page */
    cursor?: string | undefined;
    limit?: number;
};
export type list$return = {
    results: {
        staff?: boolean | undefined;
        role?: string | undefined;
        impersonatedBy?: string | undefined;
        action: string;
        fields?: string[] | undefined;
        detail?: string | undefined;
        status: number;
        code?: string | undefined;
        ip?: string | undefined;
        userAgent?: string | undefined;
        at: Date;
        lastAt?: Date | undefined;
        count?: number | undefined;
        _id: string;
        user: string;
        userName?: string | undefined;
        userEmail?: string | undefined;
        userDeleted?: boolean | undefined;
        via: {
            kind: "dashboard" | "apiKey" | "oauth" | "mcp" | "ssh";
            tool?: string | undefined;
            id?: string | undefined;
            name?: string | undefined;
        };
        target?: {
            kind: string;
            name?: string | undefined;
            id?: string | undefined;
            exists?: boolean | undefined;
        } | undefined;
    }[];
    next?: string | undefined;
};
export type exportCsv$query = {
    /** A person (the owner's view) */
    user?: string | undefined;
    /** A project, server, connection… and everything that touched it */
    ref?: string | undefined;
    /** Every action of a router, e.g. projects */
    area?: string | undefined;
    action?: string | undefined;
    via?: ("dashboard" | "apiKey" | "oauth" | "mcp" | "ssh") | undefined;
    outcome?: ("done" | "refused" | "failed") | undefined;
    /** The last day, week or month (instead of since) */
    within?: ("24h" | "7d" | "30d") | undefined;
    since?: Date | undefined;
    until?: Date | undefined;
    /** Your own account's entries instead of the workspace's */
    account?: ("true" | "false") | undefined;
};
export type exportCsv$return = string;

export const auditEventsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        list$query: list$query,
        list$return: list$return,
        exportCsv$query: exportCsv$query,
        exportCsv$return: exportCsv$return,
    };

    const methods = {
        type,
        list(data: {
        params?: undefined,
        query: list$query,
        body?: undefined,
    } & TRequestOptions<list$return>) {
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

            const res = await sdk._axios!.request(requestPayload);

            return res;
        }, data);
    },
        exportCsv(data: {
        params?: undefined,
        query: exportCsv$query,
        body?: undefined,
    } & TRequestOptions<exportCsv$return>) {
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

            const res = await sdk._axios!.request(requestPayload);

            return res;
        }, data);
    },
    } as const;

    (methods.list as any).__scope = "auditEvents";
    (methods.exportCsv as any).__scope = "auditEvents";

    sdk["_moduleGroup"].set(methods, "Monitoring");


    return methods;
};