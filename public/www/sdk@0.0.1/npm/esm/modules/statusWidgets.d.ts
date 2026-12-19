import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type list$query = {
    project?: string | undefined;
};
export type list$return = {
    _id: string;
    project: string;
    projectName: string;
    title?: string | undefined;
    shows: ("status" | "uptime" | "bars" | "responseTime" | "cpu" | "memory" | "storage" | "incidents" | "lastDeploy")[];
    theme: "auto" | "light" | "dark";
    style?: {
        /** Background; transparent shows the site's own (then pick the light or dark theme that matches it) */
        bg?: string | undefined;
        /** Text */
        fg?: string | undefined;
        /** Secondary text */
        muted?: string | undefined;
        /** Lines and empty bars */
        border?: string | undefined;
        /** Up (the bars and the status dot) */
        ok?: string | undefined;
        /** Some downtime that day */
        warn?: string | undefined;
        /** Down */
        bad?: string | undefined;
        /** Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded) */
        font?: string | undefined;
        /** Corner radius of the bars, in px */
        radius?: number | undefined;
        /** Space around the content, in px */
        padding?: number | undefined;
    } | undefined;
    /** The widget's page */
    url: string;
    /** The same data as JSON, for a site that draws its own UI (CORS open, 60 s cache) */
    json: string;
    /** The <iframe> to paste into a site */
    embed: string;
    createdAt: string;
}[];
export type create$body = {
    project?: string;
    /** Shown at the top; the project's name when empty */
    title?: string | undefined;
    /** status, uptime (24 h to 90 days), bars (the last 90 days), responseTime, cpu, memory, storage, incidents, lastDeploy */
    shows?: ("status" | "uptime" | "bars" | "responseTime" | "cpu" | "memory" | "storage" | "incidents" | "lastDeploy")[];
    theme?: "auto" | "light" | "dark";
    /** Colors, font and spacing to match the site it's embedded in */
    style?: {
        /** Background; transparent shows the site's own (then pick the light or dark theme that matches it) */
        bg?: string | undefined;
        /** Text */
        fg?: string | undefined;
        /** Secondary text */
        muted?: string | undefined;
        /** Lines and empty bars */
        border?: string | undefined;
        /** Up (the bars and the status dot) */
        ok?: string | undefined;
        /** Some downtime that day */
        warn?: string | undefined;
        /** Down */
        bad?: string | undefined;
        /** Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded) */
        font?: string | undefined;
        /** Corner radius of the bars, in px */
        radius?: number | undefined;
        /** Space around the content, in px */
        padding?: number | undefined;
    } | undefined;
};
export type create$return = {
    _id: string;
    project: string;
    projectName: string;
    title?: string | undefined;
    shows: ("status" | "uptime" | "bars" | "responseTime" | "cpu" | "memory" | "storage" | "incidents" | "lastDeploy")[];
    theme: "auto" | "light" | "dark";
    style?: {
        /** Background; transparent shows the site's own (then pick the light or dark theme that matches it) */
        bg?: string | undefined;
        /** Text */
        fg?: string | undefined;
        /** Secondary text */
        muted?: string | undefined;
        /** Lines and empty bars */
        border?: string | undefined;
        /** Up (the bars and the status dot) */
        ok?: string | undefined;
        /** Some downtime that day */
        warn?: string | undefined;
        /** Down */
        bad?: string | undefined;
        /** Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded) */
        font?: string | undefined;
        /** Corner radius of the bars, in px */
        radius?: number | undefined;
        /** Space around the content, in px */
        padding?: number | undefined;
    } | undefined;
    /** The widget's page */
    url: string;
    /** The same data as JSON, for a site that draws its own UI (CORS open, 60 s cache) */
    json: string;
    /** The <iframe> to paste into a site */
    embed: string;
    createdAt: string;
};
export type update$params = {
    id?: string;
};
export type update$body = {
    title?: (string | undefined) | undefined;
    shows?: ("status" | "uptime" | "bars" | "responseTime" | "cpu" | "memory" | "storage" | "incidents" | "lastDeploy")[] | undefined;
    theme?: ("auto" | "light" | "dark") | undefined;
    style?: ({
        /** Background; transparent shows the site's own (then pick the light or dark theme that matches it) */
        bg?: string | undefined;
        /** Text */
        fg?: string | undefined;
        /** Secondary text */
        muted?: string | undefined;
        /** Lines and empty bars */
        border?: string | undefined;
        /** Up (the bars and the status dot) */
        ok?: string | undefined;
        /** Some downtime that day */
        warn?: string | undefined;
        /** Down */
        bad?: string | undefined;
        /** Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded) */
        font?: string | undefined;
        /** Corner radius of the bars, in px */
        radius?: number | undefined;
        /** Space around the content, in px */
        padding?: number | undefined;
    } | undefined) | undefined;
};
export type update$return = {
    _id: string;
    project: string;
    projectName: string;
    title?: string | undefined;
    shows: ("status" | "uptime" | "bars" | "responseTime" | "cpu" | "memory" | "storage" | "incidents" | "lastDeploy")[];
    theme: "auto" | "light" | "dark";
    style?: {
        /** Background; transparent shows the site's own (then pick the light or dark theme that matches it) */
        bg?: string | undefined;
        /** Text */
        fg?: string | undefined;
        /** Secondary text */
        muted?: string | undefined;
        /** Lines and empty bars */
        border?: string | undefined;
        /** Up (the bars and the status dot) */
        ok?: string | undefined;
        /** Some downtime that day */
        warn?: string | undefined;
        /** Down */
        bad?: string | undefined;
        /** Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded) */
        font?: string | undefined;
        /** Corner radius of the bars, in px */
        radius?: number | undefined;
        /** Space around the content, in px */
        padding?: number | undefined;
    } | undefined;
    /** The widget's page */
    url: string;
    /** The same data as JSON, for a site that draws its own UI (CORS open, 60 s cache) */
    json: string;
    /** The <iframe> to paste into a site */
    embed: string;
    createdAt: string;
};
export type del$params = {
    id?: string;
};
export declare const statusWidgetsModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        list$query: list$query;
        list$return: list$return;
        create$body: create$body;
        create$return: create$return;
        update$params: update$params;
        update$body: update$body;
        update$return: update$return;
        del$params: del$params;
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
    readonly create: (data: {
        params?: undefined;
        query?: undefined;
        body: create$body;
    } & TRequestOptions<create$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<create$return, any, {}, any>>;
        readonly data: Promise<create$return>;
        then: <TResult1 = create$return, TResult2 = never>(onfulfilled?: ((value: create$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<create$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<create$return>;
    };
    readonly update: (data: {
        params: update$params;
        query?: undefined;
        body: update$body;
    } & TRequestOptions<update$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<update$return, any, {}, any>>;
        readonly data: Promise<update$return>;
        then: <TResult1 = update$return, TResult2 = never>(onfulfilled?: ((value: update$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<update$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<update$return>;
    };
    readonly del: (data: {
        params: del$params;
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
//# sourceMappingURL=statusWidgets.d.ts.map