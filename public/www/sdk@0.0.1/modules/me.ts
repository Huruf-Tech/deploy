import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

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

export const meModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        get$return: get$return,
        del$return: del$return,
        exportData$return: exportData$return,
        setEmail$body: setEmail$body,
        setPhoneNumber$body: setPhoneNumber$body,
        verifyPhoneNumber$body: verifyPhoneNumber$body,
    };

    const methods = {
        type,
        get(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<get$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "get");

            const method = "get";
            const toPath = compile("me/api/");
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
        del(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<del$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "del");

            const method = "delete";
            const toPath = compile("me/api/");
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
        exportData(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<exportData$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "exportData");

            const method = "get";
            const toPath = compile("me/api/export");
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
        setEmail(data: {
        params?: undefined,
        query?: undefined,
        body: setEmail$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "setEmail");

            const method = "patch";
            const toPath = compile("me/api/email");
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
        setPhoneNumber(data: {
        params?: undefined,
        query?: undefined,
        body: setPhoneNumber$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "setPhoneNumber");

            const method = "patch";
            const toPath = compile("me/api/phone-number");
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
        verifyPhoneNumber(data: {
        params?: undefined,
        query?: undefined,
        body: verifyPhoneNumber$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("me", "verifyPhoneNumber");

            const method = "patch";
            const toPath = compile("me/api/phone-number/verify");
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

    (methods.get as any).__scope = "me";
    (methods.del as any).__scope = "me";
    (methods.exportData as any).__scope = "me";
    (methods.setEmail as any).__scope = "me";
    (methods.setPhoneNumber as any).__scope = "me";
    (methods.verifyPhoneNumber as any).__scope = "me";



    return methods;
};