import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type list$return = {
    projects: {
        _id: string;
        name: string;
        slug: string;
        status: "up" | "down" | "stopped";
        down?: {
            since: string;
            cause: "replicas" | "offline" | "public";
            detail?: string | undefined;
        } | undefined;
        uptime: {
            day: number | null;
            week: number | null;
            month: number | null;
            quarter: number | null;
        };
        /** The last 90 days, oldest first; null before the project existed */
        days: {
            day: string;
            uptime: number | null;
        }[];
        incidents: {
            from: string;
            to?: string | undefined;
            cause: "replicas" | "offline" | "public";
            detail?: string | undefined;
            ms: number;
        }[];
        /** Its public address's last answer time */
        responseMs?: number | undefined;
        checkedUrl?: string | undefined;
        /** The latest hour */
        usage?: {
            hour: string;
            /** Cores per replica (p95) */
            cpu: number;
            /** Bytes per replica (p95) */
            mem: number;
            /** Bytes in its volumes */
            disk: number;
        } | undefined;
        usage24h: {
            hour: string;
            /** Cores per replica (p95) */
            cpu: number;
            /** Bytes per replica (p95) */
            mem: number;
            /** Bytes in its volumes */
            disk: number;
        }[];
        lastDeploy?: {
            status: string;
            at: string;
        } | undefined;
    }[];
};
export type get$params = {
    id?: string;
};
export type get$return = {
    _id: string;
    name: string;
    slug: string;
    status: "up" | "down" | "stopped";
    down?: {
        since: string;
        cause: "replicas" | "offline" | "public";
        detail?: string | undefined;
    } | undefined;
    uptime: {
        day: number | null;
        week: number | null;
        month: number | null;
        quarter: number | null;
    };
    /** The last 90 days, oldest first; null before the project existed */
    days: {
        day: string;
        uptime: number | null;
    }[];
    incidents: {
        from: string;
        to?: string | undefined;
        cause: "replicas" | "offline" | "public";
        detail?: string | undefined;
        ms: number;
    }[];
    /** Its public address's last answer time */
    responseMs?: number | undefined;
    checkedUrl?: string | undefined;
    /** The latest hour */
    usage?: {
        hour: string;
        /** Cores per replica (p95) */
        cpu: number;
        /** Bytes per replica (p95) */
        mem: number;
        /** Bytes in its volumes */
        disk: number;
    } | undefined;
    usage24h: {
        hour: string;
        /** Cores per replica (p95) */
        cpu: number;
        /** Bytes per replica (p95) */
        mem: number;
        /** Bytes in its volumes */
        disk: number;
    }[];
    lastDeploy?: {
        status: string;
        at: string;
    } | undefined;
};
export declare const uptimeModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        list$return: list$return;
        get$params: get$params;
        get$return: get$return;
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
    readonly get: (data: {
        params: get$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<get$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<get$return, any, {}, any>>;
        readonly data: Promise<get$return>;
        then: <TResult1 = get$return, TResult2 = never>(onfulfilled?: ((value: get$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<get$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<get$return>;
    };
};
//# sourceMappingURL=uptime.d.ts.map