import type { 
    TRequestOptions,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

export type info$return = {
    domain: string;
    sshPort: number;
    may: boolean;
    /** A lead who may allow the members they invited to open tunnels */
    allowTeam: boolean;
    /** The workspace's plan includes tunnels */
    plan: boolean;
    limit: number;
    gateway: {
        up: boolean;
        hostKey?: string | undefined;
    };
    /** The command once a key is added */
    keyCommand?: string | undefined;
};
export type list$return = {
    _id: string;
    name: string;
    url: string;
    status: "open" | "closed";
    user: string;
    userName: string;
    mine: boolean;
    via: "code" | "key";
    localPort?: number | undefined;
    protected: boolean;
    bytesIn: number;
    bytesOut: number;
    openedAt: string;
    closedAt?: string | undefined;
    reason?: string | undefined;
}[];
export type createTunnelCode$body = {
    name?: string | undefined;
    port?: number;
    password?: boolean;
    visitorPassword?: string | undefined;
};
export type createTunnelCode$return = {
    code: string;
    command: string;
    url?: string | undefined;
    login?: {
        username: string;
        password: string;
    } | undefined;
    expiresAt: string;
};
export type closeTunnelHandler$params = {
    id?: string;
};
export type setTunnelPasswordHandler$params = {
    id?: string;
};
export type setTunnelPasswordHandler$body = {
    on: boolean;
    /** Their own; without it one is generated */
    password?: string | undefined;
};
export type setTunnelPasswordHandler$return = {
    login?: {
        username: string;
        password: string;
    } | undefined;
};
export type listKeys$return = {
    _id: string;
    name: string;
    fingerprint: string;
    createdAt: string;
}[];
export type addKey$body = {
    name: string;
    publicKey: string;
};
export type addKey$return = {
    _id: string;
    fingerprint: string;
};
export type removeKey$params = {
    id?: string;
};

export const tunnelsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        info$return: info$return,
        list$return: list$return,
        createTunnelCode$body: createTunnelCode$body,
        createTunnelCode$return: createTunnelCode$return,
        closeTunnelHandler$params: closeTunnelHandler$params,
        setTunnelPasswordHandler$params: setTunnelPasswordHandler$params,
        setTunnelPasswordHandler$body: setTunnelPasswordHandler$body,
        setTunnelPasswordHandler$return: setTunnelPasswordHandler$return,
        listKeys$return: listKeys$return,
        addKey$body: addKey$body,
        addKey$return: addKey$return,
        removeKey$params: removeKey$params,
    };

    const methods = {
        type,
        info(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<info$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "info");

            const method = "get";
            const toPath = compile("tunnels/api/info");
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
        list(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<list$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "list");

            const method = "get";
            const toPath = compile("tunnels/api/");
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
        createTunnelCode(data: {
        params?: undefined,
        query?: undefined,
        body: createTunnelCode$body,
    } & TRequestOptions<createTunnelCode$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "createTunnelCode");

            const method = "post";
            const toPath = compile("tunnels/api/code");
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
        closeTunnelHandler(data: {
        params: closeTunnelHandler$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "closeTunnelHandler");

            const method = "post";
            const toPath = compile("tunnels/api/:id/close");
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
        setTunnelPasswordHandler(data: {
        params: setTunnelPasswordHandler$params,
        query?: undefined,
        body: setTunnelPasswordHandler$body,
    } & TRequestOptions<setTunnelPasswordHandler$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "setTunnelPasswordHandler");

            const method = "post";
            const toPath = compile("tunnels/api/:id/password");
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
        listKeys(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<listKeys$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "listKeys");

            const method = "get";
            const toPath = compile("tunnels/api/keys");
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
        addKey(data: {
        params?: undefined,
        query?: undefined,
        body: addKey$body,
    } & TRequestOptions<addKey$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "addKey");

            const method = "post";
            const toPath = compile("tunnels/api/keys");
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
        removeKey(data: {
        params: removeKey$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("tunnels", "removeKey");

            const method = "delete";
            const toPath = compile("tunnels/api/keys/:id");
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

    (methods.info as any).__scope = "tunnels";
    (methods.list as any).__scope = "tunnels";
    (methods.createTunnelCode as any).__scope = "tunnels";
    (methods.closeTunnelHandler as any).__scope = "tunnels";
    (methods.setTunnelPasswordHandler as any).__scope = "tunnels";
    (methods.listKeys as any).__scope = "tunnels";
    (methods.addKey as any).__scope = "tunnels";
    (methods.removeKey as any).__scope = "tunnels";

    sdk["_moduleGroup"].set(methods, "Applications");


    return methods;
};