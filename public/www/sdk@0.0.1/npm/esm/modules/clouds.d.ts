import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type list$return = {
    _id: string;
    name: string;
    provider: "aws";
    auth: {
        mode: "role" | "keys";
        roleArn?: string | undefined;
        accessKeyId?: string | undefined;
        schedulerRoleArn?: string | undefined;
    };
    accountId?: string | undefined;
    verifiedAt?: string | undefined;
    error?: string | undefined;
    features: {
        servers: {
            enabled: boolean;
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
        };
    };
    createdAt: string;
}[];
export type create$body = {
    name: string;
    provider: "aws";
    auth: {
        mode: "role";
    } | {
        mode: "keys";
        accessKeyId: string;
        secretAccessKey: string;
        schedulerRoleArn?: string | undefined;
    };
};
export type create$return = {
    _id: string;
};
export type plan$return = {
    enabled: boolean;
    connections: number;
    used: number;
    /** The platform has an AWS identity: connect with a role, not keys */
    roleAvailable: boolean;
};
export type awsTemplate$return = string;
export type get$params = {
    id?: string;
};
export type get$return = {
    _id: string;
    name: string;
    provider: "aws";
    auth: {
        mode: "role" | "keys";
        roleArn?: string | undefined;
        accessKeyId?: string | undefined;
        schedulerRoleArn?: string | undefined;
    };
    accountId?: string | undefined;
    verifiedAt?: string | undefined;
    error?: string | undefined;
    features: {
        servers: {
            enabled: boolean;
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
        };
    };
    createdAt: string;
    /** How to finish a role connection */
    setup?: {
        externalId: string;
        trustedPrincipal: string;
        connectionId: string;
        quickCreateUrl?: string | undefined;
    } | undefined;
};
export type update$params = {
    id?: string;
};
export type update$body = {
    name?: string | undefined;
    roleArn?: string | undefined;
    accessKeyId?: string | undefined;
    secretAccessKey?: string | undefined;
    schedulerRoleArn?: string | undefined;
    servers?: {
        enabled?: boolean | undefined;
        defaults?: {
            region?: string | undefined;
            instanceType?: string | undefined;
            arch?: "amd64" | "arm64";
            diskGb?: number;
            subnetId?: string | undefined;
            securityGroupId?: string | undefined;
            keyName?: string | undefined;
            ubuntu?: "24.04" | "22.04";
            imageId?: string | undefined;
            tags?: {
                [K in string]: string;
            };
            allowedRegions?: string[] | undefined;
            allowedTypes?: string[] | undefined;
        } | undefined;
    } | undefined;
};
export type update$return = {
    ok: boolean;
    verified?: boolean | undefined;
    error?: string | undefined;
};
export type del$params = {
    id?: string;
};
export type del$query = {
    removeSchedules?: ("true" | "false") | undefined;
};
export type verify$params = {
    id?: string;
};
export type verify$return = {
    ok: boolean;
    accountId?: string | undefined;
    error?: string | undefined;
};
export type regions$params = {
    id?: string;
};
export type regions$return = string[];
export type sizes$params = {
    id?: string;
};
export type sizes$query = {
    region: string;
    arch?: "amd64" | "arm64";
};
export type sizes$return = {
    type: string;
    vcpu: number;
    memMb: number;
    arch: "amd64" | "arm64";
    monthlyUsd?: number | undefined;
    previousGeneration?: boolean | undefined;
    gpus?: number | undefined;
}[];
export type options$params = {
    id?: string;
};
export type options$query = {
    region: string;
};
export type options$return = {
    subnets: {
        id: string;
        name?: string | undefined;
        vpcId: string;
        zone: string;
    }[];
    securityGroups: {
        id: string;
        name: string;
        vpcId: string;
    }[];
    keyPairs: string[];
};
export declare const cloudsModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        list$return: list$return;
        create$body: create$body;
        create$return: create$return;
        plan$return: plan$return;
        awsTemplate$return: awsTemplate$return;
        get$params: get$params;
        get$return: get$return;
        update$params: update$params;
        update$body: update$body;
        update$return: update$return;
        del$params: del$params;
        del$query: del$query;
        verify$params: verify$params;
        verify$return: verify$return;
        regions$params: regions$params;
        regions$return: regions$return;
        sizes$params: sizes$params;
        sizes$query: sizes$query;
        sizes$return: sizes$return;
        options$params: options$params;
        options$query: options$query;
        options$return: options$return;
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
    readonly plan: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<plan$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<plan$return, any, {}, any>>;
        readonly data: Promise<plan$return>;
        then: <TResult1 = plan$return, TResult2 = never>(onfulfilled?: ((value: plan$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<plan$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<plan$return>;
    };
    readonly awsTemplate: (data?: {
        params?: undefined;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<awsTemplate$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<string, any, {}, any>>;
        readonly data: Promise<string>;
        then: <TResult1 = string, TResult2 = never>(onfulfilled?: ((value: string) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<string | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<string>;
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
        query: del$query;
        body?: undefined;
    } & TRequestOptions<unknown>) => {
        readonly raw: Promise<import("axios").AxiosResponse<unknown, any, {}, any>>;
        readonly data: Promise<unknown>;
        then: <TResult1 = unknown, TResult2 = never>(onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<unknown>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<unknown>;
    };
    readonly verify: (data: {
        params: verify$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<verify$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<verify$return, any, {}, any>>;
        readonly data: Promise<verify$return>;
        then: <TResult1 = verify$return, TResult2 = never>(onfulfilled?: ((value: verify$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<verify$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<verify$return>;
    };
    readonly regions: (data: {
        params: regions$params;
        query?: undefined;
        body?: undefined;
    } & TRequestOptions<regions$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<regions$return, any, {}, any>>;
        readonly data: Promise<regions$return>;
        then: <TResult1 = regions$return, TResult2 = never>(onfulfilled?: ((value: regions$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<regions$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<regions$return>;
    };
    readonly sizes: (data: {
        params: sizes$params;
        query: sizes$query;
        body?: undefined;
    } & TRequestOptions<sizes$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<sizes$return, any, {}, any>>;
        readonly data: Promise<sizes$return>;
        then: <TResult1 = sizes$return, TResult2 = never>(onfulfilled?: ((value: sizes$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<sizes$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<sizes$return>;
    };
    readonly options: (data: {
        params: options$params;
        query: options$query;
        body?: undefined;
    } & TRequestOptions<options$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<options$return, any, {}, any>>;
        readonly data: Promise<options$return>;
        then: <TResult1 = options$return, TResult2 = never>(onfulfilled?: ((value: options$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<options$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<options$return>;
    };
};
//# sourceMappingURL=clouds.d.ts.map