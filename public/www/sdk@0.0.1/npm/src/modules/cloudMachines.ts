import type { 
    TRequestOptions,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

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

export const cloudMachinesModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        connections$return: connections$return,
        launch$body: launch$body,
        launch$return: launch$return,
        launchStatus$params: launchStatus$params,
        launchStatus$return: launchStatus$return,
        abandon$params: abandon$params,
        launchOutput$params: launchOutput$params,
        launchOutput$return: launchOutput$return,
        machine$params: machine$params,
        machine$return: machine$return,
        power$params: power$params,
        power$body: power$body,
        keepOn$params: keepOn$params,
        keepOn$body: keepOn$body,
        powerSchedule$params: powerSchedule$params,
        powerSchedule$body: powerSchedule$body,
        resize$params: resize$params,
        resize$body: resize$body,
        growDisk$params: growDisk$params,
        growDisk$body: growDisk$body,
        unlink$params: unlink$params,
        terminate$params: terminate$params,
        instances$query: instances$query,
        instances$return: instances$return,
        link$body: link$body,
        installRemotely$body: installRemotely$body,
        installRemotely$return: installRemotely$return,
    };

    const methods = {
        type,
        connections(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<connections$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "connections");

            const method = "get";
            const toPath = compile("cloudMachines/api/connections");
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
        launch(data: {
        params?: undefined,
        query?: undefined,
        body: launch$body,
    } & TRequestOptions<launch$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "launch");

            const method = "post";
            const toPath = compile("cloudMachines/api/launch");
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
        launchStatus(data: {
        params: launchStatus$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<launchStatus$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "launchStatus");

            const method = "get";
            const toPath = compile("cloudMachines/api/launch/:id");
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
        abandon(data: {
        params: abandon$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "abandon");

            const method = "delete";
            const toPath = compile("cloudMachines/api/launch/:id");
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
        launchOutput(data: {
        params: launchOutput$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<launchOutput$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "launchOutput");

            const method = "get";
            const toPath = compile("cloudMachines/api/launch/:id/console");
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
        machine(data: {
        params: machine$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<machine$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "machine");

            const method = "get";
            const toPath = compile("cloudMachines/api/servers/:id");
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
        power(data: {
        params: power$params,
        query?: undefined,
        body: power$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "power");

            const method = "post";
            const toPath = compile("cloudMachines/api/servers/:id/power");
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
        keepOn(data: {
        params: keepOn$params,
        query?: undefined,
        body: keepOn$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "keepOn");

            const method = "put";
            const toPath = compile("cloudMachines/api/servers/:id/keepRunning");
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
        powerSchedule(data: {
        params: powerSchedule$params,
        query?: undefined,
        body: powerSchedule$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "powerSchedule");

            const method = "put";
            const toPath = compile("cloudMachines/api/servers/:id/schedule");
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
        resize(data: {
        params: resize$params,
        query?: undefined,
        body: resize$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "resize");

            const method = "post";
            const toPath = compile("cloudMachines/api/servers/:id/resize");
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
        growDisk(data: {
        params: growDisk$params,
        query?: undefined,
        body: growDisk$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "growDisk");

            const method = "post";
            const toPath = compile("cloudMachines/api/servers/:id/disk");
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
        unlink(data: {
        params: unlink$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "unlink");

            const method = "post";
            const toPath = compile("cloudMachines/api/servers/:id/unlink");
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
        terminate(data: {
        params: terminate$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "terminate");

            const method = "post";
            const toPath = compile("cloudMachines/api/servers/:id/terminate");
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
        instances(data: {
        params?: undefined,
        query: instances$query,
        body?: undefined,
    } & TRequestOptions<instances$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "instances");

            const method = "get";
            const toPath = compile("cloudMachines/api/instances");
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
        link(data: {
        params?: undefined,
        query?: undefined,
        body: link$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "link");

            const method = "post";
            const toPath = compile("cloudMachines/api/link");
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
        installRemotely(data: {
        params?: undefined,
        query?: undefined,
        body: installRemotely$body,
    } & TRequestOptions<installRemotely$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("cloudMachines", "installRemotely");

            const method = "post";
            const toPath = compile("cloudMachines/api/installWithSsm");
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

    (methods.connections as any).__scope = "cloudMachines";
    (methods.launch as any).__scope = "cloudMachines";
    (methods.launchStatus as any).__scope = "cloudMachines";
    (methods.abandon as any).__scope = "cloudMachines";
    (methods.launchOutput as any).__scope = "cloudMachines";
    (methods.machine as any).__scope = "cloudMachines";
    (methods.power as any).__scope = "cloudMachines";
    (methods.keepOn as any).__scope = "cloudMachines";
    (methods.powerSchedule as any).__scope = "cloudMachines";
    (methods.resize as any).__scope = "cloudMachines";
    (methods.growDisk as any).__scope = "cloudMachines";
    (methods.unlink as any).__scope = "cloudMachines";
    (methods.terminate as any).__scope = "cloudMachines";
    (methods.instances as any).__scope = "cloudMachines";
    (methods.link as any).__scope = "cloudMachines";
    (methods.installRemotely as any).__scope = "cloudMachines";

    sdk["_moduleGroup"].set(methods, "Infrastructure");


    return methods;
};