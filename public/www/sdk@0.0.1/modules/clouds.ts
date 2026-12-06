import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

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

export const cloudsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        list$return: list$return,
        create$body: create$body,
        create$return: create$return,
        plan$return: plan$return,
        awsTemplate$return: awsTemplate$return,
        get$params: get$params,
        get$return: get$return,
        update$params: update$params,
        update$body: update$body,
        update$return: update$return,
        del$params: del$params,
        del$query: del$query,
        verify$params: verify$params,
        verify$return: verify$return,
        regions$params: regions$params,
        regions$return: regions$return,
        sizes$params: sizes$params,
        sizes$query: sizes$query,
        sizes$return: sizes$return,
        options$params: options$params,
        options$query: options$query,
        options$return: options$return,
    };

    const methods = {
        type,
        list(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<list$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "list");

            const method = "get";
            const toPath = compile("clouds/api/");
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
            sdk.checkPermission("clouds", "create");

            const method = "post";
            const toPath = compile("clouds/api/");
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
        plan(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<plan$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "plan");

            const method = "get";
            const toPath = compile("clouds/api/plan");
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
        awsTemplate(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<awsTemplate$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "awsTemplate");

            const method = "get";
            const toPath = compile("clouds/api/aws/template");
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
        get(data: {
        params: get$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<get$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "get");

            const method = "get";
            const toPath = compile("clouds/api/:id");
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
            sdk.checkPermission("clouds", "update");

            const method = "patch";
            const toPath = compile("clouds/api/:id");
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
        query: del$query,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "del");

            const method = "delete";
            const toPath = compile("clouds/api/:id");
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
        verify(data: {
        params: verify$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<verify$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "verify");

            const method = "post";
            const toPath = compile("clouds/api/:id/verify");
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
        regions(data: {
        params: regions$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<regions$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "regions");

            const method = "get";
            const toPath = compile("clouds/api/:id/regions");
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
        sizes(data: {
        params: sizes$params,
        query: sizes$query,
        body?: undefined,
    } & TRequestOptions<sizes$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "sizes");

            const method = "get";
            const toPath = compile("clouds/api/:id/sizes");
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
        options(data: {
        params: options$params,
        query: options$query,
        body?: undefined,
    } & TRequestOptions<options$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("clouds", "options");

            const method = "get";
            const toPath = compile("clouds/api/:id/options");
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

    (methods.list as any).__scope = "clouds";
    (methods.create as any).__scope = "clouds";
    (methods.plan as any).__scope = "clouds";
    (methods.awsTemplate as any).__scope = "clouds";
    (methods.get as any).__scope = "clouds";
    (methods.update as any).__scope = "clouds";
    (methods.del as any).__scope = "clouds";
    (methods.verify as any).__scope = "clouds";
    (methods.regions as any).__scope = "clouds";
    (methods.sizes as any).__scope = "clouds";
    (methods.options as any).__scope = "clouds";

    sdk["_moduleGroup"].set(methods, "Infrastructure");


    return methods;
};