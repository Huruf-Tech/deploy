import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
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
export declare const ingressModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        acmeChallenge$params: acmeChallenge$params;
        traefik$return: traefik$return;
        openTunnelGateway$body: openTunnelGateway$body;
        openTunnelGateway$return: openTunnelGateway$return;
        tunnelGatewayHeartbeat$body: tunnelGatewayHeartbeat$body;
        tunnelGatewayHeartbeat$return: tunnelGatewayHeartbeat$return;
        tunnelGatewayEnded$body: tunnelGatewayEnded$body;
        frp$body: frp$body;
        frp$return: frp$return;
    };
    readonly acmeChallenge: (data: {
        params: acmeChallenge$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly traefik: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<traefik$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<traefik$return, any, {}, any>>;
        readonly data: Promise<traefik$return>;
        then: <TResult1 = traefik$return, TResult2 = never>(onfulfilled?: ((value: traefik$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<traefik$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<traefik$return>;
    };
    readonly openTunnelGateway: (data: {
        params?: undefined;
        query?: undefined;
        body: openTunnelGateway$body;
    } & TRequestOptions<openTunnelGateway$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<openTunnelGateway$return, any, {}, any>>;
        readonly data: Promise<openTunnelGateway$return>;
        then: <TResult1 = openTunnelGateway$return, TResult2 = never>(onfulfilled?: ((value: openTunnelGateway$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<openTunnelGateway$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<openTunnelGateway$return>;
    };
    readonly tunnelGatewayHeartbeat: (data: {
        params?: undefined;
        query?: undefined;
        body: tunnelGatewayHeartbeat$body;
    } & TRequestOptions<tunnelGatewayHeartbeat$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<tunnelGatewayHeartbeat$return, any, {}, any>>;
        readonly data: Promise<tunnelGatewayHeartbeat$return>;
        then: <TResult1 = tunnelGatewayHeartbeat$return, TResult2 = never>(onfulfilled?: ((value: tunnelGatewayHeartbeat$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<tunnelGatewayHeartbeat$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<tunnelGatewayHeartbeat$return>;
    };
    readonly tunnelGatewayEnded: (data: {
        params?: undefined;
        query?: undefined;
        body: tunnelGatewayEnded$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly frp: (data: {
        params?: undefined;
        query?: undefined;
        body: frp$body;
    } & TRequestOptions<frp$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<frp$return, any, {}, any>>;
        readonly data: Promise<frp$return>;
        then: <TResult1 = frp$return, TResult2 = never>(onfulfilled?: ((value: frp$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<frp$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<frp$return>;
    };
};
//# sourceMappingURL=ingress.d.ts.map