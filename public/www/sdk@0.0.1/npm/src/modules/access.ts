import type { 
    TRequestOptions,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

export type me$return = {
    owner: boolean;
    open: boolean;
    opensAt?: string | undefined;
    canInvite: boolean;
    sharedVariables: "view" | "edit";
    servers: {
        _id: string;
        see: boolean;
        use: boolean;
        deploy: boolean;
        shell: boolean;
    }[];
    projects: {
        _id: string;
        view: boolean;
        deploy: boolean;
        secrets: boolean;
    }[];
    clouds: {
        _id: string;
        power: boolean;
        launch: boolean;
    }[];
};
export type members$return = {
    _id: string;
    user: string;
    name: string;
    email: string;
    role?: string | undefined;
    /** The lead's name, if not the owner */
    invitedBy?: string | undefined;
    twoFactor: boolean;
    expiresAt?: string | undefined;
    schedule?: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | undefined;
    overrideUntil?: string | undefined;
    sharedVariables: "view" | "edit";
    /** May open tunnels (PLAN §38) */
    tunnels: boolean;
    /** A lead may let the members they invited open tunnels */
    teamTunnels: boolean;
    grants: number;
}[];
export type member$params = {
    id?: string;
};
export type member$return = {
    _id: string;
    user: string;
    name: string;
    email: string;
    role?: string | undefined;
    /** The lead's name, if not the owner */
    invitedBy?: string | undefined;
    twoFactor: boolean;
    expiresAt?: string | undefined;
    schedule?: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | undefined;
    overrideUntil?: string | undefined;
    sharedVariables: "view" | "edit";
    /** May open tunnels (PLAN §38) */
    tunnels: boolean;
    /** A lead may let the members they invited open tunnels */
    teamTunnels: boolean;
    grants: number;
    access: {
        _id: string;
        target: {
            kind: "server" | "serverFolder" | "allServers" | "project" | "projectFolder" | "allProjects" | "cloudConnection";
            id?: string | undefined;
        };
        /** The server's, project's or folder's */
        name: string;
        level: "use" | "view" | "deploy" | "power" | "launch" | "deny";
        shell?: boolean | undefined;
        secrets?: boolean | undefined;
        share?: boolean | undefined;
        projects?: boolean | undefined;
        expiresAt?: string | undefined;
    }[];
};
export type grantAccess$params = {
    id?: string;
};
export type grantAccess$body = {
    targets: {
        kind: "server" | "serverFolder" | "allServers" | "project" | "projectFolder" | "allProjects" | "cloudConnection";
        /** The server, project or folder; none for all */
        id?: string | undefined;
    }[];
    level: "use" | "view" | "deploy" | "power" | "launch" | "deny";
    shell?: boolean | undefined;
    secrets?: boolean | undefined;
    /** A lead may pass it on to their team */
    share?: boolean | undefined;
    /** Servers: false gives the server without the projects on it (default: with them) */
    projects?: boolean | undefined;
    expiresAt?: Date | undefined;
};
export type revokeAccess$params = {
    id?: string;
};
export type setWorkingHours$params = {
    id?: string;
};
export type setWorkingHours$body = {
    schedule: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | null;
};
export type allowOutsideHours$params = {
    id?: string;
};
export type allowOutsideHours$body = {
    /** 0 ends it */
    hours: number;
};
export type setSharedVariableAccess$params = {
    id?: string;
};
export type setSharedVariableAccess$body = {
    mode: "view" | "edit";
};
export type setTunnelAccess$params = {
    id?: string;
};
export type setTunnelAccess$body = {
    allowed: boolean;
};
export type setTeamTunnelAccess$params = {
    id?: string;
};
export type setTeamTunnelAccess$body = {
    allowed: boolean;
};

export const accessModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        me$return: me$return,
        members$return: members$return,
        member$params: member$params,
        member$return: member$return,
        grantAccess$params: grantAccess$params,
        grantAccess$body: grantAccess$body,
        revokeAccess$params: revokeAccess$params,
        setWorkingHours$params: setWorkingHours$params,
        setWorkingHours$body: setWorkingHours$body,
        allowOutsideHours$params: allowOutsideHours$params,
        allowOutsideHours$body: allowOutsideHours$body,
        setSharedVariableAccess$params: setSharedVariableAccess$params,
        setSharedVariableAccess$body: setSharedVariableAccess$body,
        setTunnelAccess$params: setTunnelAccess$params,
        setTunnelAccess$body: setTunnelAccess$body,
        setTeamTunnelAccess$params: setTeamTunnelAccess$params,
        setTeamTunnelAccess$body: setTeamTunnelAccess$body,
    };

    const methods = {
        type,
        me(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<me$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "me");

            const method = "get";
            const toPath = compile("access/api/me");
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
        members(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<members$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "members");

            const method = "get";
            const toPath = compile("access/api/members");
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
        member(data: {
        params: member$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<member$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "member");

            const method = "get";
            const toPath = compile("access/api/members/:id");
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
        grantAccess(data: {
        params: grantAccess$params,
        query?: undefined,
        body: grantAccess$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "grantAccess");

            const method = "post";
            const toPath = compile("access/api/members/:id/grants");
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
        revokeAccess(data: {
        params: revokeAccess$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "revokeAccess");

            const method = "delete";
            const toPath = compile("access/api/grants/:id");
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
        setWorkingHours(data: {
        params: setWorkingHours$params,
        query?: undefined,
        body: setWorkingHours$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "setWorkingHours");

            const method = "put";
            const toPath = compile("access/api/members/:id/schedule");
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
        allowOutsideHours(data: {
        params: allowOutsideHours$params,
        query?: undefined,
        body: allowOutsideHours$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "allowOutsideHours");

            const method = "put";
            const toPath = compile("access/api/members/:id/allowNow");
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
        setSharedVariableAccess(data: {
        params: setSharedVariableAccess$params,
        query?: undefined,
        body: setSharedVariableAccess$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "setSharedVariableAccess");

            const method = "put";
            const toPath = compile("access/api/members/:id/sharedVariables");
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
        setTunnelAccess(data: {
        params: setTunnelAccess$params,
        query?: undefined,
        body: setTunnelAccess$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "setTunnelAccess");

            const method = "put";
            const toPath = compile("access/api/members/:id/tunnels");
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
        setTeamTunnelAccess(data: {
        params: setTeamTunnelAccess$params,
        query?: undefined,
        body: setTeamTunnelAccess$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("access", "setTeamTunnelAccess");

            const method = "put";
            const toPath = compile("access/api/members/:id/teamTunnels");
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

    (methods.me as any).__scope = "access";
    (methods.members as any).__scope = "access";
    (methods.member as any).__scope = "access";
    (methods.grantAccess as any).__scope = "access";
    (methods.revokeAccess as any).__scope = "access";
    (methods.setWorkingHours as any).__scope = "access";
    (methods.allowOutsideHours as any).__scope = "access";
    (methods.setSharedVariableAccess as any).__scope = "access";
    (methods.setTunnelAccess as any).__scope = "access";
    (methods.setTeamTunnelAccess as any).__scope = "access";



    return methods;
};