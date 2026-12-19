import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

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

export const statusWidgetsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        list$query: list$query,
        list$return: list$return,
        create$body: create$body,
        create$return: create$return,
        update$params: update$params,
        update$body: update$body,
        update$return: update$return,
        del$params: del$params,
    };

    const methods = {
        type,
        list(data: {
        params?: undefined,
        query: list$query,
        body?: undefined,
    } & TRequestOptions<list$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("statusWidgets", "list");

            const method = "get";
            const toPath = compile("statusWidgets/api/");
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
        create(data: {
        params?: undefined,
        query?: undefined,
        body: create$body,
    } & TRequestOptions<create$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("statusWidgets", "create");

            const method = "post";
            const toPath = compile("statusWidgets/api/");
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
        update(data: {
        params: update$params,
        query?: undefined,
        body: update$body,
    } & TRequestOptions<update$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("statusWidgets", "update");

            const method = "patch";
            const toPath = compile("statusWidgets/api/:id");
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
        del(data: {
        params: del$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("statusWidgets", "del");

            const method = "delete";
            const toPath = compile("statusWidgets/api/:id");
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

    (methods.list as any).__scope = "statusWidgets";
    (methods.create as any).__scope = "statusWidgets";
    (methods.update as any).__scope = "statusWidgets";
    (methods.del as any).__scope = "statusWidgets";

    sdk["_moduleGroup"].set(methods, "Monitoring");


    return methods;
};