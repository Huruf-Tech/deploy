import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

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

export const securityModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        state$return: state$return,
        setAttack$body: setAttack$body,
        setAttack$return: setAttack$return,
        passkeyOptions$return: passkeyOptions$return,
        confirmPasskey$body: confirmPasskey$body,
        confirmPasskey$return: confirmPasskey$return,
        confirm$body: confirm$body,
        confirm$return: confirm$return,
        unlockServerShell$body: unlockServerShell$body,
        unlockServerShell$return: unlockServerShell$return,
    };

    const methods = {
        type,
        state(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<state$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "state");

            const method = "get";
            const toPath = compile("security/api/state");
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
        setAttack(data: {
        params?: undefined,
        query?: undefined,
        body: setAttack$body,
    } & TRequestOptions<setAttack$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "setAttack");

            const method = "put";
            const toPath = compile("security/api/attackMode");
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
        passkeyOptions(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<passkeyOptions$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "passkeyOptions");

            const method = "post";
            const toPath = compile("security/api/stepUp/passkey/options");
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
        confirmPasskey(data: {
        params?: undefined,
        query?: undefined,
        body: confirmPasskey$body,
    } & TRequestOptions<confirmPasskey$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "confirmPasskey");

            const method = "post";
            const toPath = compile("security/api/stepUp/passkey");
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
        confirm(data: {
        params?: undefined,
        query?: undefined,
        body: confirm$body,
    } & TRequestOptions<confirm$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "confirm");

            const method = "post";
            const toPath = compile("security/api/stepUp");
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
        unlockServerShell(data: {
        params?: undefined,
        query?: undefined,
        body: unlockServerShell$body,
    } & TRequestOptions<unlockServerShell$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("security", "unlockServerShell");

            const method = "post";
            const toPath = compile("security/api/shellUnlock");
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

    (methods.state as any).__scope = "security";
    (methods.setAttack as any).__scope = "security";
    (methods.passkeyOptions as any).__scope = "security";
    (methods.confirmPasskey as any).__scope = "security";
    (methods.confirm as any).__scope = "security";
    (methods.unlockServerShell as any).__scope = "security";

    sdk["_moduleGroup"].set(methods, "Security");


    return methods;
};