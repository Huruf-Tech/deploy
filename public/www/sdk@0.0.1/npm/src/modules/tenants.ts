import type { 
    TRequestOptions,
    TFilters,
    TPagination,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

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
        name: string;
        logo?: string | undefined;
        deletionRequestedAt?: (Date | null) | undefined;
        deletionScheduledAt?: (Date | null) | undefined;
        deletionRequest?: (string | null) | undefined;
        createdBy: string;
        createdAt: Date | undefined;
        _id: string;
    }[];
};
export type create$body = {
    name: string;
    logo?: string | undefined;
};
export type create$return = {
    tenantId: unknown;
    memberId: unknown;
};
export type update$params = {
    id: string;
};
export type update$body = {
    name?: string | undefined;
    logo?: (string | undefined) | undefined;
};
export type del$params = {
    id: string;
};
export type del$return = {
    _id: unknown;
    graceEndsAt: Date;
    purgeAt: Date;
};
export type restore$params = {
    id: string;
};

export const tenantsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        count$query: count$query,
        count$return: count$return,
        get$params: get$params,
        get$query: get$query,
        get$return: get$return,
        create$body: create$body,
        create$return: create$return,
        update$params: update$params,
        update$body: update$body,
        del$params: del$params,
        del$return: del$return,
        restore$params: restore$params,
    };

    const methods = {
        type,
        count(data: {
        params?: undefined,
        query: count$query,
        body?: undefined,
    } & TRequestOptions<count$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tenants", "count");

            const method = "get";
            const toPath = compile("tenants/api/count");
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
            sdk.checkPermission("tenants", "get");

            const method = "get";
            const toPath = compile("tenants/api{/:id}");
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
        create(data: {
        params?: undefined,
        query?: undefined,
        body: create$body,
    } & TRequestOptions<create$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tenants", "create");

            const method = "post";
            const toPath = compile("tenants/api/");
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
        update(data: {
        params: update$params,
        query?: undefined,
        body: update$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tenants", "update");

            const method = "patch";
            const toPath = compile("tenants/api/:id");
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
        del(data: {
        params: del$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<del$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tenants", "del");

            const method = "delete";
            const toPath = compile("tenants/api/:id");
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
            sdk.checkPermission("tenants", "restore");

            const method = "post";
            const toPath = compile("tenants/api/:id/restore");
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

    (methods.count as any).__scope = "tenants";
    (methods.get as any).__scope = "tenants";
    (methods.create as any).__scope = "tenants";
    (methods.update as any).__scope = "tenants";
    (methods.del as any).__scope = "tenants";
    (methods.restore as any).__scope = "tenants";

    sdk["_moduleGroup"].set(methods, "IAM");

    sdk["_moduleMetadata"].set(methods, {"crud":{"schema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"name":{"type":"string"},"logo":{"type":"string","format":"uri"},"deletionRequestedAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"deletionScheduledAt":{"anyOf":[{"type":"string","format":"date-time"},{"type":"null"}]},"deletionRequest":{"anyOf":[{"tsType":"string"},{"type":"null"}]},"createdBy":{"tsType":"string"},"createdAt":{"default":"2026-12-10T12:08:14.190Z","type":"string","format":"date-time"}},"required":["name","createdBy","createdAt"],"additionalProperties":false},"insertSchema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"name":{"type":"string"},"logo":{"type":"string","format":"uri"}},"required":["name"]}}});

    return methods;
};