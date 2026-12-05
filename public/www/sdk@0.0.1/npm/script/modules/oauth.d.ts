import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type authorize$query = {
    response_type: "code";
    client_id: string;
    scope: string;
    state?: string | undefined;
    code_challenge: string;
    code_challenge_method: "S256";
    nonce?: string | undefined;
    resource?: string | undefined;
    redirect_uri: string;
};
export type consent$query = {
    response_type: "code";
    client_id: string;
    scope: string;
    state?: string | undefined;
    code_challenge: string;
    code_challenge_method: "S256";
    nonce?: string | undefined;
    resource?: string | undefined;
    redirect_uri: string;
};
export type consent$body = {
    resourceGrant: {
        [K in string]: string[];
    };
};
export type consent$return = {
    _id: string;
};
export type token$body = {
    grant_type: "authorization_code" | "refresh_token";
    client_id: string;
    code?: string | undefined;
    code_verifier?: string | undefined;
    redirect_uri?: string | undefined;
    refresh_token?: string | undefined;
    resource?: string | undefined;
};
export type token$return = {
    token_type: "Bearer";
    refresh_token?: string | undefined;
    access_token: string;
    id_token?: string | undefined;
    expires_in: number;
};
export type revoke$body = {
    client_id?: string | undefined;
    token_type_hint?: ("refresh_token" | "access_token") | undefined;
    token: string;
};
export type register$body = {
    redirect_uris: string[];
    client_name?: string | undefined;
    client_uri?: string | undefined;
    logo_uri?: string | undefined;
    grant_types?: string[] | undefined;
    response_types?: string[] | undefined;
    token_endpoint_auth_method?: string | undefined;
    scope?: string | undefined;
    [x: string]: unknown;
};
export type clientInfo$query = {
    client_id: string;
    scope?: string | undefined;
    redirect_uri?: string | undefined;
};
export type clientInfo$return = {
    _id: string;
    name: string;
    description?: string | undefined;
    logo?: string | undefined;
    dynamic: boolean;
    redirectAllowed: boolean;
    scopes: {
        name: string;
        description?: string | undefined;
    }[];
};
export type consents$return = {
    results: {
        _id: string;
        client: {
            _id: string;
            name: string;
            dynamic: boolean;
        };
        scopes: string[];
        createdAt: Date;
        lastUsedAt?: Date | undefined;
    }[];
};
export type revokeConsent$params = {
    id: string;
};
export declare const oauthModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        authorize$query: authorize$query;
        consent$query: consent$query;
        consent$body: consent$body;
        consent$return: consent$return;
        token$body: token$body;
        token$return: token$return;
        revoke$body: revoke$body;
        register$body: register$body;
        clientInfo$query: clientInfo$query;
        clientInfo$return: clientInfo$return;
        consents$return: consents$return;
        revokeConsent$params: revokeConsent$params;
    };
    readonly authorize: (data: {
        params?: undefined;
        query: authorize$query;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly consent: (data: {
        params?: undefined;
        query: consent$query;
        body: consent$body;
    } & TRequestOptions<consent$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<consent$return, any, {}, any>>;
        readonly data: Promise<consent$return>;
        then: <TResult1 = consent$return, TResult2 = never>(onfulfilled?: ((value: consent$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<consent$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<consent$return>;
    };
    readonly token: (data: {
        params?: undefined;
        query?: undefined;
        body: token$body;
    } & TRequestOptions<token$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<token$return, any, {}, any>>;
        readonly data: Promise<token$return>;
        then: <TResult1 = token$return, TResult2 = never>(onfulfilled?: ((value: token$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<token$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<token$return>;
    };
    readonly revoke: (data: {
        params?: undefined;
        query?: undefined;
        body: revoke$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly register: (data: {
        params?: undefined;
        query?: undefined;
        body: register$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly clientInfo: (data: {
        params?: undefined;
        query: clientInfo$query;
        body?: undefined;
    } & TRequestOptions<clientInfo$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<clientInfo$return, any, {}, any>>;
        readonly data: Promise<clientInfo$return>;
        then: <TResult1 = clientInfo$return, TResult2 = never>(onfulfilled?: ((value: clientInfo$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<clientInfo$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<clientInfo$return>;
    };
    readonly consents: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<consents$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<consents$return, any, {}, any>>;
        readonly data: Promise<consents$return>;
        then: <TResult1 = consents$return, TResult2 = never>(onfulfilled?: ((value: consents$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<consents$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<consents$return>;
    };
    readonly revokeConsent: (data: {
        params: revokeConsent$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly userinfo: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly jwks: (data?: {
        params?: undefined;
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
//# sourceMappingURL=oauth.d.ts.map