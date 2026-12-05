import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type connections$return = {
    _id: string;
    name: string;
    provider: "aws";
    verified: boolean;
    defaults: {
        region?: string | undefined;
        instanceType?: string | undefined;
        arch: "amd64" | "arm64";
        diskGb: number;
        subnetId?: string | undefined;
        securityGroupId?: string | undefined;
        keyName?: string | undefined;
        ubuntu: "24.04" | "22.04";
        imageId?: string | undefined;
        tags: {
            [K in string]: string;
        };
        allowedRegions?: string[] | undefined;
        allowedTypes?: string[] | undefined;
    };
    capabilities: {
        [K in string]: boolean;
    };
    /** The caller may add machines with it */
    launch: boolean;
}[];
export type launch$body = {
    connection?: string;
    region: string;
    instanceType: string;
    arch: "amd64" | "arm64";
    diskGb: number;
    name: string;
    /** Run apps on this machine itself, never partitions (PLAN §27.6) */
    direct?: boolean | undefined;
    subnetId?: string | undefined;
    securityGroupId?: string | undefined;
    keyName?: string | undefined;
    schedule?: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | undefined;
};
export type launch$return = {
    session: string;
};
export type launchStatus$params = {
    id?: string;
};
export type launchStatus$return = {
    status: "installing" | "registered" | "online" | "failed";
    steps: {
        at: string;
        message: string;
    }[];
    error?: string | undefined;
    server?: string | undefined;
    instanceId?: string | undefined;
};
export type abandon$params = {
    id?: string;
};
export type launchOutput$params = {
    id?: string;
};
export type launchOutput$return = {
    output: string;
};
export type machine$params = {
    id?: string;
};
export type machine$return = {
    provider: "aws";
    region: string;
    instanceId: string;
    instanceType: string;
    arch: "amd64" | "arm64";
    launchedByUs: boolean;
    connection: {
        _id: string;
        name: string;
    } | null;
    state?: ("pending" | "running" | "stopping" | "stopped" | "shutting-down" | "terminated") | undefined;
    publicIp?: string | undefined;
    monthlyUsd?: number | undefined;
    schedule?: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | undefined;
    keepUntil?: string | undefined;
    expectedOff?: ("stopped" | "schedule") | undefined;
    can: {
        power: boolean;
        manage: boolean;
    };
    capabilities: {
        [K in string]: boolean;
    };
    partitions: number;
    rented: boolean;
    /** Projects with domains that run only here */
    warnings: string[];
};
export type power$params = {
    id?: string;
};
export type power$body = {
    action: "start" | "stop" | "reboot";
    /** Starting outside its schedule: keep it on until then (2 hours if left out) */
    until?: Date | undefined;
};
export type keepOn$params = {
    id?: string;
};
export type keepOn$body = {
    until: Date | null;
};
export type powerSchedule$params = {
    id?: string;
};
export type powerSchedule$body = {
    schedule: {
        timezone: string;
        windows: {
            days: number[];
            from: string;
            to: string;
        }[];
    } | null;
};
export type resize$params = {
    id?: string;
};
export type resize$body = {
    instanceType: string;
};
export type growDisk$params = {
    id?: string;
};
export type growDisk$body = {
    gb: number;
};
export type unlink$params = {
    id?: string;
};
export type terminate$params = {
    id?: string;
};
export type instances$query = {
    connection?: string;
    region: string;
};
export type instances$return = {
    id: string;
    name?: string | undefined;
    type: string;
    state: string;
    arch: "amd64" | "arm64";
    publicIp?: string | undefined;
    privateIp?: string | undefined;
    launchedAt?: string | undefined;
    managed: boolean;
    linked?: {
        _id: string;
        name: string;
    } | undefined;
    /** A server at the same address */
    match?: {
        _id: string;
        name: string;
    } | undefined;
}[];
export type link$body = {
    connection?: string;
    region: string;
    instanceId: string;
    server?: string;
};
export type installRemotely$body = {
    connection?: string;
    region: string;
    instanceId: string;
    direct?: boolean | undefined;
};
export type installRemotely$return = {
    session: string;
};
export declare const cloudMachinesModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        connections$return: connections$return;
        launch$body: launch$body;
        launch$return: launch$return;
        launchStatus$params: launchStatus$params;
        launchStatus$return: launchStatus$return;
        abandon$params: abandon$params;
        launchOutput$params: launchOutput$params;
        launchOutput$return: launchOutput$return;
        machine$params: machine$params;
        machine$return: machine$return;
        power$params: power$params;
        power$body: power$body;
        keepOn$params: keepOn$params;
        keepOn$body: keepOn$body;
        powerSchedule$params: powerSchedule$params;
        powerSchedule$body: powerSchedule$body;
        resize$params: resize$params;
        resize$body: resize$body;
        growDisk$params: growDisk$params;
        growDisk$body: growDisk$body;
        unlink$params: unlink$params;
        terminate$params: terminate$params;
        instances$query: instances$query;
        instances$return: instances$return;
        link$body: link$body;
        installRemotely$body: installRemotely$body;
        installRemotely$return: installRemotely$return;
    };
    readonly connections: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<connections$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<connections$return, any, {}, any>>;
        readonly data: Promise<connections$return>;
        then: <TResult1 = connections$return, TResult2 = never>(onfulfilled?: ((value: connections$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<connections$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<connections$return>;
    };
    readonly launch: (data: {
        params?: undefined;
        query?: undefined;
        body: launch$body;
    } & TRequestOptions<launch$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<launch$return, any, {}, any>>;
        readonly data: Promise<launch$return>;
        then: <TResult1 = launch$return, TResult2 = never>(onfulfilled?: ((value: launch$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<launch$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<launch$return>;
    };
    readonly launchStatus: (data: {
        params: launchStatus$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<launchStatus$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<launchStatus$return, any, {}, any>>;
        readonly data: Promise<launchStatus$return>;
        then: <TResult1 = launchStatus$return, TResult2 = never>(onfulfilled?: ((value: launchStatus$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<launchStatus$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<launchStatus$return>;
    };
    readonly abandon: (data: {
        params: abandon$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly launchOutput: (data: {
        params: launchOutput$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<launchOutput$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<launchOutput$return, any, {}, any>>;
        readonly data: Promise<launchOutput$return>;
        then: <TResult1 = launchOutput$return, TResult2 = never>(onfulfilled?: ((value: launchOutput$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<launchOutput$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<launchOutput$return>;
    };
    readonly machine: (data: {
        params: machine$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<machine$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<machine$return, any, {}, any>>;
        readonly data: Promise<machine$return>;
        then: <TResult1 = machine$return, TResult2 = never>(onfulfilled?: ((value: machine$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<machine$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<machine$return>;
    };
    readonly power: (data: {
        params: power$params;
        query?: undefined;
        body: power$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly keepOn: (data: {
        params: keepOn$params;
        query?: undefined;
        body: keepOn$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly powerSchedule: (data: {
        params: powerSchedule$params;
        query?: undefined;
        body: powerSchedule$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly resize: (data: {
        params: resize$params;
        query?: undefined;
        body: resize$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly growDisk: (data: {
        params: growDisk$params;
        query?: undefined;
        body: growDisk$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly unlink: (data: {
        params: unlink$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly terminate: (data: {
        params: terminate$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly instances: (data: {
        params?: undefined;
        query: instances$query;
        body?: undefined;
    } & TRequestOptions<instances$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<instances$return, any, {}, any>>;
        readonly data: Promise<instances$return>;
        then: <TResult1 = instances$return, TResult2 = never>(onfulfilled?: ((value: instances$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<instances$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<instances$return>;
    };
    readonly link: (data: {
        params?: undefined;
        query?: undefined;
        body: link$body;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly installRemotely: (data: {
        params?: undefined;
        query?: undefined;
        body: installRemotely$body;
    } & TRequestOptions<installRemotely$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<installRemotely$return, any, {}, any>>;
        readonly data: Promise<installRemotely$return>;
        then: <TResult1 = installRemotely$return, TResult2 = never>(onfulfilled?: ((value: installRemotely$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<installRemotely$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<installRemotely$return>;
    };
};
//# sourceMappingURL=cloudMachines.d.ts.map