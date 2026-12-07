import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type state$return = {
    on: boolean;
    since?: Date | undefined;
    by?: string | undefined;
    reason?: string | undefined;
    /** This account is listed in ATTACK_MODE_ADMINS */
    canControl: boolean;
};
export type setAttack$body = {
    on: boolean;
    reason?: string | undefined;
};
export type setAttack$return = {
    on: boolean;
    since?: Date | undefined;
    by?: string | undefined;
    reason?: string | undefined;
    /** This account is listed in ATTACK_MODE_ADMINS */
    canControl: boolean;
};
export type passkeyOptions$return = {
    [K in string]: unknown;
};
export type confirmPasskey$body = {
    /** The credential's toJSON() */
    response: {
        [K in string]: unknown;
    };
};
export type confirmPasskey$return = {
    until: Date;
};
export type confirm$body = {
    code: string;
};
export type confirm$return = {
    until: Date;
};
export type unlockServerShell$body = {
    server?: string;
    code: string;
};
export type unlockServerShell$return = {
    until: Date;
};
export declare const securityModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        state$return: state$return;
        setAttack$body: setAttack$body;
        setAttack$return: setAttack$return;
        passkeyOptions$return: passkeyOptions$return;
        confirmPasskey$body: confirmPasskey$body;
        confirmPasskey$return: confirmPasskey$return;
        confirm$body: confirm$body;
        confirm$return: confirm$return;
        unlockServerShell$body: unlockServerShell$body;
        unlockServerShell$return: unlockServerShell$return;
    };
    readonly state: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<state$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<state$return, any, {}, any>>;
        readonly data: Promise<state$return>;
        then: <TResult1 = state$return, TResult2 = never>(onfulfilled?: ((value: state$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<state$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<state$return>;
    };
    readonly setAttack: (data: {
        params?: undefined;
        query?: undefined;
        body: setAttack$body;
    } & TRequestOptions<setAttack$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<setAttack$return, any, {}, any>>;
        readonly data: Promise<setAttack$return>;
        then: <TResult1 = setAttack$return, TResult2 = never>(onfulfilled?: ((value: setAttack$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<setAttack$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<setAttack$return>;
    };
    readonly passkeyOptions: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<passkeyOptions$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<passkeyOptions$return, any, {}, any>>;
        readonly data: Promise<passkeyOptions$return>;
        then: <TResult1 = passkeyOptions$return, TResult2 = never>(onfulfilled?: ((value: passkeyOptions$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<passkeyOptions$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<passkeyOptions$return>;
    };
    readonly confirmPasskey: (data: {
        params?: undefined;
        query?: undefined;
        body: confirmPasskey$body;
    } & TRequestOptions<confirmPasskey$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<confirmPasskey$return, any, {}, any>>;
        readonly data: Promise<confirmPasskey$return>;
        then: <TResult1 = confirmPasskey$return, TResult2 = never>(onfulfilled?: ((value: confirmPasskey$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<confirmPasskey$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<confirmPasskey$return>;
    };
    readonly confirm: (data: {
        params?: undefined;
        query?: undefined;
        body: confirm$body;
    } & TRequestOptions<confirm$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<confirm$return, any, {}, any>>;
        readonly data: Promise<confirm$return>;
        then: <TResult1 = confirm$return, TResult2 = never>(onfulfilled?: ((value: confirm$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<confirm$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<confirm$return>;
    };
    readonly unlockServerShell: (data: {
        params?: undefined;
        query?: undefined;
        body: unlockServerShell$body;
    } & TRequestOptions<unlockServerShell$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unlockServerShell$return, any, {}, any>>;
        readonly data: Promise<unlockServerShell$return>;
        then: <TResult1 = unlockServerShell$return, TResult2 = never>(onfulfilled?: ((value: unlockServerShell$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unlockServerShell$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unlockServerShell$return>;
    };
};
//# sourceMappingURL=security.d.ts.map