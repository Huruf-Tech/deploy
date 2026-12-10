import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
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
export declare const tunnelsModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        info$return: info$return;
        list$return: list$return;
        createTunnelCode$body: createTunnelCode$body;
        createTunnelCode$return: createTunnelCode$return;
        closeTunnelHandler$params: closeTunnelHandler$params;
        setTunnelPasswordHandler$params: setTunnelPasswordHandler$params;
        setTunnelPasswordHandler$body: setTunnelPasswordHandler$body;
        setTunnelPasswordHandler$return: setTunnelPasswordHandler$return;
        listKeys$return: listKeys$return;
        addKey$body: addKey$body;
        addKey$return: addKey$return;
        removeKey$params: removeKey$params;
    };
    readonly info: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<info$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<info$return, any, {}, any>>;
        readonly data: Promise<info$return>;
        then: <TResult1 = info$return, TResult2 = never>(onfulfilled?: ((value: info$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<info$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<info$return>;
    };
    readonly list: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<list$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<list$return, any, {}, any>>;
        readonly data: Promise<list$return>;
        then: <TResult1 = list$return, TResult2 = never>(onfulfilled?: ((value: list$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<list$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<list$return>;
    };
    readonly createTunnelCode: (data: {
        params?: undefined;
        query?: undefined;
        body: createTunnelCode$body;
    } & TRequestOptions<createTunnelCode$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<createTunnelCode$return, any, {}, any>>;
        readonly data: Promise<createTunnelCode$return>;
        then: <TResult1 = createTunnelCode$return, TResult2 = never>(onfulfilled?: ((value: createTunnelCode$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<createTunnelCode$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<createTunnelCode$return>;
    };
    readonly closeTunnelHandler: (data: {
        params: closeTunnelHandler$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setTunnelPasswordHandler: (data: {
        params: setTunnelPasswordHandler$params;
        query?: undefined;
        body: setTunnelPasswordHandler$body;
    } & TRequestOptions<setTunnelPasswordHandler$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<setTunnelPasswordHandler$return, any, {}, any>>;
        readonly data: Promise<setTunnelPasswordHandler$return>;
        then: <TResult1 = setTunnelPasswordHandler$return, TResult2 = never>(onfulfilled?: ((value: setTunnelPasswordHandler$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<setTunnelPasswordHandler$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<setTunnelPasswordHandler$return>;
    };
    readonly listKeys: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<listKeys$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<listKeys$return, any, {}, any>>;
        readonly data: Promise<listKeys$return>;
        then: <TResult1 = listKeys$return, TResult2 = never>(onfulfilled?: ((value: listKeys$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<listKeys$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<listKeys$return>;
    };
    readonly addKey: (data: {
        params?: undefined;
        query?: undefined;
        body: addKey$body;
    } & TRequestOptions<addKey$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<addKey$return, any, {}, any>>;
        readonly data: Promise<addKey$return>;
        then: <TResult1 = addKey$return, TResult2 = never>(onfulfilled?: ((value: addKey$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<addKey$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<addKey$return>;
    };
    readonly removeKey: (data: {
        params: removeKey$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
};
//# sourceMappingURL=tunnels.d.ts.map