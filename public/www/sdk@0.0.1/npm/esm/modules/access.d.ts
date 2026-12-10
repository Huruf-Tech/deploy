import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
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
export declare const accessModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        me$return: me$return;
        members$return: members$return;
        member$params: member$params;
        member$return: member$return;
        grantAccess$params: grantAccess$params;
        grantAccess$body: grantAccess$body;
        revokeAccess$params: revokeAccess$params;
        setWorkingHours$params: setWorkingHours$params;
        setWorkingHours$body: setWorkingHours$body;
        allowOutsideHours$params: allowOutsideHours$params;
        allowOutsideHours$body: allowOutsideHours$body;
        setSharedVariableAccess$params: setSharedVariableAccess$params;
        setSharedVariableAccess$body: setSharedVariableAccess$body;
        setTunnelAccess$params: setTunnelAccess$params;
        setTunnelAccess$body: setTunnelAccess$body;
        setTeamTunnelAccess$params: setTeamTunnelAccess$params;
        setTeamTunnelAccess$body: setTeamTunnelAccess$body;
    };
    readonly me: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<me$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<me$return, any, {}, any>>;
        readonly data: Promise<me$return>;
        then: <TResult1 = me$return, TResult2 = never>(onfulfilled?: ((value: me$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<me$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<me$return>;
    };
    readonly members: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<members$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<members$return, any, {}, any>>;
        readonly data: Promise<members$return>;
        then: <TResult1 = members$return, TResult2 = never>(onfulfilled?: ((value: members$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<members$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<members$return>;
    };
    readonly member: (data: {
        params: member$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<member$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<member$return, any, {}, any>>;
        readonly data: Promise<member$return>;
        then: <TResult1 = member$return, TResult2 = never>(onfulfilled?: ((value: member$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<member$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<member$return>;
    };
    readonly grantAccess: (data: {
        params: grantAccess$params;
        query?: undefined;
        body: grantAccess$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly revokeAccess: (data: {
        params: revokeAccess$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setWorkingHours: (data: {
        params: setWorkingHours$params;
        query?: undefined;
        body: setWorkingHours$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly allowOutsideHours: (data: {
        params: allowOutsideHours$params;
        query?: undefined;
        body: allowOutsideHours$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setSharedVariableAccess: (data: {
        params: setSharedVariableAccess$params;
        query?: undefined;
        body: setSharedVariableAccess$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setTunnelAccess: (data: {
        params: setTunnelAccess$params;
        query?: undefined;
        body: setTunnelAccess$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly setTeamTunnelAccess: (data: {
        params: setTeamTunnelAccess$params;
        query?: undefined;
        body: setTeamTunnelAccess$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
};
//# sourceMappingURL=access.d.ts.map