import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type list$query = {
    /** A person (the owner's view) */
    user?: string | undefined;
    /** A project, server, connection… and everything that touched it */
    ref?: string | undefined;
    /** Every action of a router, e.g. projects */
    area?: string | undefined;
    action?: string | undefined;
    via?: ("dashboard" | "apiKey" | "oauth" | "mcp" | "ssh") | undefined;
    outcome?: ("done" | "refused" | "failed") | undefined;
    /** The last day, week or month (instead of since) */
    within?: ("24h" | "7d" | "30d") | undefined;
    since?: Date | undefined;
    until?: Date | undefined;
    /** Your own account's entries instead of the workspace's */
    account?: ("true" | "false") | undefined;
    /** The `next` of the previous page */
    cursor?: string | undefined;
    limit?: number;
};
export type list$return = {
    results: {
        staff?: boolean | undefined;
        role?: string | undefined;
        impersonatedBy?: string | undefined;
        action: string;
        fields?: string[] | undefined;
        detail?: string | undefined;
        status: number;
        code?: string | undefined;
        ip?: string | undefined;
        userAgent?: string | undefined;
        at: Date;
        lastAt?: Date | undefined;
        count?: number | undefined;
        _id: string;
        user: string;
        userName?: string | undefined;
        userEmail?: string | undefined;
        userDeleted?: boolean | undefined;
        via: {
            kind: "dashboard" | "apiKey" | "oauth" | "mcp" | "ssh";
            tool?: string | undefined;
            id?: string | undefined;
            name?: string | undefined;
        };
        target?: {
            kind: string;
            name?: string | undefined;
            id?: string | undefined;
            exists?: boolean | undefined;
        } | undefined;
    }[];
    next?: string | undefined;
};
export type exportCsv$query = {
    /** A person (the owner's view) */
    user?: string | undefined;
    /** A project, server, connection… and everything that touched it */
    ref?: string | undefined;
    /** Every action of a router, e.g. projects */
    area?: string | undefined;
    action?: string | undefined;
    via?: ("dashboard" | "apiKey" | "oauth" | "mcp" | "ssh") | undefined;
    outcome?: ("done" | "refused" | "failed") | undefined;
    /** The last day, week or month (instead of since) */
    within?: ("24h" | "7d" | "30d") | undefined;
    since?: Date | undefined;
    until?: Date | undefined;
    /** Your own account's entries instead of the workspace's */
    account?: ("true" | "false") | undefined;
};
export type exportCsv$return = string;
export declare const auditEventsModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        list$query: list$query;
        list$return: list$return;
        exportCsv$query: exportCsv$query;
        exportCsv$return: exportCsv$return;
    };
    readonly list: (data: {
        params?: undefined;
        query: list$query;
        body?: undefined;
    } & TRequestOptions<list$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<list$return, any, {}, any>>;
        readonly data: Promise<list$return>;
        then: <TResult1 = list$return, TResult2 = never>(onfulfilled?: ((value: list$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<list$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<list$return>;
    };
    readonly exportCsv: (data: {
        params?: undefined;
        query: exportCsv$query;
        body?: undefined;
    } & TRequestOptions<exportCsv$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<string, any, {}, any>>;
        readonly data: Promise<string>;
        then: <TResult1 = string, TResult2 = never>(onfulfilled?: ((value: string) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<string | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<string>;
    };
};
//# sourceMappingURL=auditEvents.d.ts.map