import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

export type list$return = {
    projects: {
        _id: string;
        name: string;
        slug: string;
        status: "up" | "down" | "stopped";
        down?: {
            since: string;
            cause: "replicas" | "offline" | "public";
            detail?: string | undefined;
        } | undefined;
        uptime: {
            day: number | null;
            week: number | null;
            month: number | null;
            quarter: number | null;
        };
        /** The last 90 days, oldest first; null before the project existed */
        days: {
            day: string;
            uptime: number | null;
        }[];
        incidents: {
            from: string;
            to?: string | undefined;
            cause: "replicas" | "offline" | "public";
            detail?: string | undefined;
            ms: number;
        }[];
        /** Its public address's last answer time */
        responseMs?: number | undefined;
        checkedUrl?: string | undefined;
        /** The latest hour */
        usage?: {
            hour: string;
            /** Cores per replica (p95) */
            cpu: number;
            /** Bytes per replica (p95) */
            mem: number;
            /** Bytes in its volumes */
            disk: number;
        } | undefined;
        usage24h: {
            hour: string;
            /** Cores per replica (p95) */
            cpu: number;
            /** Bytes per replica (p95) */
            mem: number;
            /** Bytes in its volumes */
            disk: number;
        }[];
        lastDeploy?: {
            status: string;
            at: string;
        } | undefined;
    }[];
};
export type get$params = {
    id?: string;
};
export type get$return = {
    _id: string;
    name: string;
    slug: string;
    status: "up" | "down" | "stopped";
    down?: {
        since: string;
        cause: "replicas" | "offline" | "public";
        detail?: string | undefined;
    } | undefined;
    uptime: {
        day: number | null;
        week: number | null;
        month: number | null;
        quarter: number | null;
    };
    /** The last 90 days, oldest first; null before the project existed */
    days: {
        day: string;
        uptime: number | null;
    }[];
    incidents: {
        from: string;
        to?: string | undefined;
        cause: "replicas" | "offline" | "public";
        detail?: string | undefined;
        ms: number;
    }[];
    /** Its public address's last answer time */
    responseMs?: number | undefined;
    checkedUrl?: string | undefined;
    /** The latest hour */
    usage?: {
        hour: string;
        /** Cores per replica (p95) */
        cpu: number;
        /** Bytes per replica (p95) */
        mem: number;
        /** Bytes in its volumes */
        disk: number;
    } | undefined;
    usage24h: {
        hour: string;
        /** Cores per replica (p95) */
        cpu: number;
        /** Bytes per replica (p95) */
        mem: number;
        /** Bytes in its volumes */
        disk: number;
    }[];
    lastDeploy?: {
        status: string;
        at: string;
    } | undefined;
};

export const uptimeModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        list$return: list$return,
        get$params: get$params,
        get$return: get$return,
    };

    const methods = {
        type,
        list(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<list$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("uptime", "list");

            const method = "get";
            const toPath = compile("uptime/api/");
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
        get(data: {
        params: get$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<get$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("uptime", "get");

            const method = "get";
            const toPath = compile("uptime/api/:id");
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

    (methods.list as any).__scope = "uptime";
    (methods.get as any).__scope = "uptime";

    sdk["_moduleGroup"].set(methods, "Monitoring");


    return methods;
};