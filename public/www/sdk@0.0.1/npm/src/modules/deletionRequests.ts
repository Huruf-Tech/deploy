import type { 
    TRequestOptions,
    TFilters,
    TPagination,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

export type cancel$body = {
    token: string;
};
export type restore$params = {
    id?: string;
};
export type expedite$params = {
    id?: string;
};
export type retry$params = {
    id?: string;
};
export type count$query = {
    /** Client side filters */
    filters?: TFilters | undefined;
    /** Client side sub-filters (Just a second layer of filters) */
    subFilters?: TFilters | undefined;
};
export type count$return = {
    count: number;
};
export type get$params = {
    id?: string | undefined;
};
export type get$query = TPagination;
export type get$return = {
    results: {
        kind: "user" | "tenant";
        target: string;
        email?: (string | null) | undefined;
        emailHash?: (string | null) | undefined;
        targetLabel?: (string | null) | undefined;
        requestedBy?: (string | null) | undefined;
        requestedByType: "self" | "admin" | "system";
        reason?: (string | null) | undefined;
        status: "grace" | "final" | "purging" | "completed" | "cancelled";
        cancelToken?: (string | null) | undefined;
        graceEndsAt: Date;
        purgeAt: Date;
        steps: {
            handler: string;
            stage: "purge" | "after";
            status: "pending" | "done" | "failed";
            attempts: number;
            error?: (string | null) | undefined;
            updatedAt: Date;
        }[];
        claimedAt?: (Date | null) | undefined;
        lastError?: (string | null) | undefined;
        finalizedAt?: (Date | null) | undefined;
        completedAt?: (Date | null) | undefined;
        cancelledAt?: (Date | null) | undefined;
        cancelledBy?: (string | null) | undefined;
        recordPurgeAt?: (Date | null) | undefined;
        createdAt: Date | undefined;
        updatedAt: Date | undefined;
        _id: string;
    }[];
};

export const deletionRequestsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        cancel$body: cancel$body,
        restore$params: restore$params,
        expedite$params: expedite$params,
        retry$params: retry$params,
        count$query: count$query,
        count$return: count$return,
        get$params: get$params,
        get$query: get$query,
        get$return: get$return,
    };

    const methods = {
        type,
        cancel(data: {
        params?: undefined,
        query?: undefined,
        body: cancel$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "cancel");

            const method = "post";
            const toPath = compile("deletionRequests/api/cancel");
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
        restore(data: {
        params: restore$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "restore");

            const method = "post";
            const toPath = compile("deletionRequests/api/:id/restore");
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
        expedite(data: {
        params: expedite$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "expedite");

            const method = "post";
            const toPath = compile("deletionRequests/api/:id/expedite");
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
        retry(data: {
        params: retry$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "retry");

            const method = "post";
            const toPath = compile("deletionRequests/api/:id/retry");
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
        process(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "process");

            const method = "post";
            const toPath = compile("deletionRequests/api/process");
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
        count(data: {
        params?: undefined,
        query: count$query,
        body?: undefined,
    } & TRequestOptions<count$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "count");

            const method = "get";
            const toPath = compile("deletionRequests/api/count");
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
        query: get$query,
        body?: undefined,
    } & TRequestOptions<get$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("deletionRequests", "get");

            const method = "get";
            const toPath = compile("deletionRequests/api{/:id}");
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

    (methods.cancel as any).__scope = "deletionRequests";
    (methods.restore as any).__scope = "deletionRequests";
    (methods.expedite as any).__scope = "deletionRequests";
    (methods.retry as any).__scope = "deletionRequests";
    (methods.process as any).__scope = "deletionRequests";
    (methods.count as any).__scope = "deletionRequests";
    (methods.get as any).__scope = "deletionRequests";

    sdk["_moduleGroup"].set(methods, "Admin");

    sdk["_moduleMetadata"].set(methods, {"crud":{"schema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"kind":{"type":"string","enum":["user","tenant"],"canFilter":true,"label":"Kind"},"target":{"tsType":"string","canFilter":true,"label":"Target"},"email":{"type":["string","null"]},"emailHash":{"type":["string","null"]},"targetLabel":{"type":["string","null"]},"requestedBy":{"anyOf":[{"tsType":"string"},{"type":"null"}]},"requestedByType":{"type":"string","enum":["self","admin","system"]},"reason":{"anyOf":[{"type":"string","maxLength":1000},{"type":"null"}]},"status":{"type":"string","enum":["grace","final","purging","completed","cancelled"],"canFilter":true,"label":"Status"},"cancelToken":{"type":["string","null"]},"graceEndsAt":{"canFilter":true,"label":"Grace Ends At","type":"string","format":"date-time"},"purgeAt":{"canFilter":true,"label":"Purge At","type":"string","format":"date-time"},"steps":{"default":[],"type":"array","items":{"type":"object","properties":{"handler":{"type":"string"},"stage":{"type":"string","enum":["purge","after"]},"status":{"type":"string","enum":["pending","done","failed"]},"attempts":{"default":0,"type":"number"},"error":{"type":["string","null"]},"updatedAt":{"type":"string","format":"date-time"}},"required":["handler","stage","status","attempts","updatedAt"],"additionalProperties":false}},"claimedAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"lastError":{"type":["string","null"]},"finalizedAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"completedAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"cancelledAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"cancelledBy":{"anyOf":[{"tsType":"string"},{"type":"null"}]},"recordPurgeAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"createdAt":{"default":"2026-12-10T12:32:08.000Z","type":"string","format":"date-time"},"updatedAt":{"default":"2026-12-10T12:32:08.000Z","type":"string","format":"date-time"}},"required":["kind","target","requestedByType","status","graceEndsAt","purgeAt","steps","createdAt","updatedAt"],"additionalProperties":false}}});

    return methods;
};