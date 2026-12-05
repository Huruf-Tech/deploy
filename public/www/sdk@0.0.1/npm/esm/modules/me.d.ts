import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type get$return = {
    name: string;
    image?: string | undefined;
    email: string;
    fcmTokens?: string[] | undefined;
    emailVerified: boolean;
    phoneNumber?: string | undefined;
    phoneNumberVerified?: boolean | undefined;
    phoneNumberVerificationCode?: string | undefined;
    phoneNumberVerificationRequestAt?: Date | undefined;
    role: string;
    banned?: (boolean | null) | undefined;
    banReason?: (string | null) | undefined;
    banExpires?: (Date | null) | undefined;
    deletionRequestedAt?: (Date | null) | undefined;
    deletionScheduledAt?: (Date | null) | undefined;
    deletionRequest?: (string | null) | undefined;
    createdAt: Date;
    updatedAt: Date;
    _id: string;
};
export type del$return = {
    _id: string;
    graceEndsAt: Date;
    purgeAt: Date;
};
export type exportData$return = {
    [K in string]: any;
};
export type setEmail$body = {
    newEmail: string;
    callbackURL?: string | undefined;
};
export type setPhoneNumber$body = {
    phoneNumber: string;
};
export type verifyPhoneNumber$body = {
    code: string;
};
export declare const meModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        get$return: get$return;
        del$return: del$return;
        exportData$return: exportData$return;
        setEmail$body: setEmail$body;
        setPhoneNumber$body: setPhoneNumber$body;
        verifyPhoneNumber$body: verifyPhoneNumber$body;
    };
    readonly get: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<get$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<get$return, any, {}, any>>;
        readonly data: Promise<get$return>;
        then: <TResult1 = get$return, TResult2 = never>(onfulfilled?: ((value: get$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<get$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<get$return>;
    };
    readonly del: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<del$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<del$return, any, {}, any>>;
        readonly data: Promise<del$return>;
        then: <TResult1 = del$return, TResult2 = never>(onfulfilled?: ((value: del$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<del$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<del$return>;
    };
    readonly exportData: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<exportData$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<exportData$return, any, {}, any>>;
        readonly data: Promise<exportData$return>;
        then: <TResult1 = exportData$return, TResult2 = never>(onfulfilled?: ((value: exportData$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<exportData$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<exportData$return>;
    };
    readonly setEmail: (data: {
        params?: undefined;
        query?: undefined;
        body: setEmail$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setPhoneNumber: (data: {
        params?: undefined;
        query?: undefined;
        body: setPhoneNumber$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly verifyPhoneNumber: (data: {
        params?: undefined;
        query?: undefined;
        body: verifyPhoneNumber$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
};
//# sourceMappingURL=me.d.ts.map