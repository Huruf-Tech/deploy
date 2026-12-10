import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

export type acmeChallenge$params = {
    token: string;
};
export type traefik$return = {
    [K in string]: unknown;
};
export type openTunnelGateway$body = {
    code?: string | undefined;
    key?: string | undefined;
    name?: string | undefined;
    port: number;
    remote?: string | undefined;
};
export type openTunnelGateway$return = {
    id: string;
    url: string;
    protected?: boolean | undefined;
    /** The app's port on the member's computer, when known */
    localPort?: number | undefined;
};
export type tunnelGatewayHeartbeat$body = {
    tunnels: {
        id: string;
        bytesIn: number;
        bytesOut: number;
    }[];
    hostKey?: string | undefined;
};
export type tunnelGatewayHeartbeat$return = {
    close: string[];
};
export type tunnelGatewayEnded$body = {
    id: string;
    bytesIn: number;
    bytesOut: number;
};
export type frp$body = {
    op?: string | undefined;
    content?: {
        [K in string]: unknown;
    } | undefined;
};
export type frp$return = {
    [K in string]: unknown;
};

export const ingressModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        acmeChallenge$params: acmeChallenge$params,
        traefik$return: traefik$return,
        openTunnelGateway$body: openTunnelGateway$body,
        openTunnelGateway$return: openTunnelGateway$return,
        tunnelGatewayHeartbeat$body: tunnelGatewayHeartbeat$body,
        tunnelGatewayHeartbeat$return: tunnelGatewayHeartbeat$return,
        tunnelGatewayEnded$body: tunnelGatewayEnded$body,
        frp$body: frp$body,
        frp$return: frp$return,
    };

    const methods = {
        type,
        acmeChallenge(data: {
        params: acmeChallenge$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "acmeChallenge");

            const method = "get";
            const toPath = compile("ingress/api/acme-challenge/:token");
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
        traefik(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<traefik$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "traefik");

            const method = "get";
            const toPath = compile("ingress/api/traefik");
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
        openTunnelGateway(data: {
        params?: undefined,
        query?: undefined,
        body: openTunnelGateway$body,
    } & TRequestOptions<openTunnelGateway$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "openTunnelGateway");

            const method = "post";
            const toPath = compile("ingress/api/tunnels/open");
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
        tunnelGatewayHeartbeat(data: {
        params?: undefined,
        query?: undefined,
        body: tunnelGatewayHeartbeat$body,
    } & TRequestOptions<tunnelGatewayHeartbeat$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "tunnelGatewayHeartbeat");

            const method = "post";
            const toPath = compile("ingress/api/tunnels/heartbeat");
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
        tunnelGatewayEnded(data: {
        params?: undefined,
        query?: undefined,
        body: tunnelGatewayEnded$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "tunnelGatewayEnded");

            const method = "post";
            const toPath = compile("ingress/api/tunnels/ended");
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
        frp(data: {
        params?: undefined,
        query?: undefined,
        body: frp$body,
    } & TRequestOptions<frp$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("ingress", "frp");

            const method = "post";
            const toPath = compile("ingress/api/frp");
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

    (methods.acmeChallenge as any).__scope = "ingress";
    (methods.traefik as any).__scope = "ingress";
    (methods.openTunnelGateway as any).__scope = "ingress";
    (methods.tunnelGatewayHeartbeat as any).__scope = "ingress";
    (methods.tunnelGatewayEnded as any).__scope = "ingress";
    (methods.frp as any).__scope = "ingress";

    sdk["_moduleGroup"].set(methods, "Ingress");


    return methods;
};