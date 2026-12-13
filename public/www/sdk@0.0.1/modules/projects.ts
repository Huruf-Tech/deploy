import type { 
    TRequestOptions,
} from "../types.ts";
import type { BaseSDK } from "../base.ts";

import { compile } from "path-to-regexp";

export type list$return = {
    _id: string;
    name: string;
    slug: string;
    kind: "app" | "service";
    /** Its folder (project group) */
    group?: string | undefined;
    status: "new" | "deploying" | "running" | "failed";
    stopped?: boolean | undefined;
    /** Short description, e.g. acme/shop@main */
    source: string;
    sourceType: "github" | "git" | "image" | "template" | "compose";
    servers: number;
    /** Where it runs now, else where its next deploy places it */
    serverNames: string[];
    /** Its app class for capacity footprints (PLAN §7.1) */
    template?: {
        _id: string;
        name: string;
    } | undefined;
    runtime: {
        cpuReserve: number;
        memReserveMb: number;
    };
    publicPort?: number | undefined;
    release?: number | undefined;
    lastDeployment?: {
        status: "queued" | "building" | "deploying" | "healthy" | "failed" | "cancelled";
        createdAt: string;
        commit?: {
            sha: string;
            message?: string | undefined;
            author?: string | undefined;
        } | undefined;
    } | undefined;
    updatedAt: string;
}[];
export type create$body = {
    name: string;
    slug: string;
    group?: string | undefined;
    source: {
        type: "github";
        gitIntegration?: string;
        installation: number;
        /** owner/name */
        repo: string;
        branch: string;
    } | {
        type: "git";
        /** https://… for public repos, or git@host:owner/repo.git with the deploy key */
        url: string;
        branch: string;
    } | {
        type: "image";
        image: string;
    } | {
        /** One-click service: everything comes from the template */
        type: "template";
    } | {
        /** A compose file pasted by the user (stored encrypted) */
        type: "compose";
    };
    build?: {
        mode?: ("template" | "dockerfile" | "compose" | "none") | undefined;
        rootDir?: string | undefined;
        dockerfilePath?: string | undefined;
        composePath?: string | undefined;
    } | undefined;
    template?: {
        template?: string;
        /** Latest when omitted */
        version?: number | undefined;
    } | undefined;
    /** Template inputs; secret ones become project secret variables */
    inputs?: {
        [K in string]: unknown;
    };
    /** The compose file, for the `compose` source */
    compose?: string | undefined;
    /** Project variables to create with it (e.g. a pasted .env) */
    variables?: {
        key: string;
        value: string;
        isSecret?: boolean;
        stage?: ("build" | "runtime" | "both") | undefined;
    }[];
    runtime?: {
        port?: (number | undefined) | undefined;
        healthcheckPath?: (string | undefined) | undefined;
        command?: (string[] | undefined) | undefined;
        cpuLimit?: (number | undefined) | undefined;
        memLimitMb?: (number | undefined) | undefined;
        cpuReserve?: number | undefined;
        memReserveMb?: number | undefined;
        healthTimeoutSec?: number | undefined;
    } | undefined;
    servers: string[];
    replicasPerServer?: number;
    autoscale?: {
        min: number;
        max: number;
        /** Target CPU per replica, as a percent of its CPU limit (else reservation) */
        cpuPercent?: number | undefined;
        /** Target memory per replica, as a percent of its memory limit (else reservation) */
        memPercent?: number | undefined;
        cooldownSec?: number;
    } | undefined;
    publicPort?: number | undefined;
    volumes?: {
        name: string;
        mountPath: string;
        /** S3 storage connection; the volume is local when absent */
        storage?: string | undefined;
        /** Folder in the bucket; <project-slug>/<volume> when empty */
        path?: string | undefined;
    }[];
    deployStrategy?: ("rolling" | "allAtOnce" | "stopFirst") | undefined;
    autoDeploy?: boolean;
    needsPrivateNetwork?: boolean;
    distribution?: "auto" | "perServer" | "registry";
    registry?: string | undefined;
    /** Required for rolling or all-at-once with local volumes (PLAN §10) */
    acknowledgeVolumeRisk?: boolean | undefined;
    /** Start the first deploy right away. Not the same as autoDeploy (deploy on every push). A generic Git source waits for its deploy key either way. */
    deployNow?: boolean;
};
export type create$return = {
    _id: string;
    deployKeyPublic?: string | undefined;
    deployment?: string | undefined;
    deployError?: string | undefined;
};
export type placementInfo$return = {
    server: string;
    name: string;
    rented: boolean;
    labels: {
        [K in string]: string;
    };
    online: boolean;
    /** A cloud machine off on purpose (PLAN §33.6) */
    expectedOff?: ("stopped" | "schedule") | undefined;
    /** Its container check failed (PLAN §36.3) */
    cantStartContainers?: boolean | undefined;
    cpuCores: number;
    memoryMb: number;
    cpuReserved: number;
    memReservedMb: number;
    cpuFree: number;
    memFreeMb: number;
    publicPorts: number[];
}[];
export type get$params = {
    id?: string;
};
export type get$return = {
    _id: string;
    name: string;
    slug: string;
    kind: "app" | "service";
    group?: string | undefined;
    status: "new" | "deploying" | "running" | "failed";
    source: {
        type: "github";
        gitIntegration: string;
        installation: number;
        /** owner/name */
        repo: string;
        branch: string;
    } | {
        type: "git";
        /** https://… for public repos, or git@host:owner/repo.git with the deploy key */
        url: string;
        branch: string;
    } | {
        type: "image";
        image: string;
    } | {
        /** One-click service: everything comes from the template */
        type: "template";
    } | {
        /** A compose file pasted by the user (stored encrypted) */
        type: "compose";
    };
    build: {
        mode: string;
        rootDir: string;
        dockerfilePath: string;
        composePath: string;
    };
    template?: {
        template: string;
        version: number;
    } | undefined;
    templateInputs: {
        [K in string]: string | number | boolean;
    };
    runtime: {
        /** Port the app listens on inside the container */
        port?: number | undefined;
        healthcheckPath?: string | undefined;
        command?: string[] | undefined;
        cpuLimit?: number | undefined;
        memLimitMb?: number | undefined;
        cpuReserve: number;
        memReserveMb: number;
        healthTimeoutSec: number;
    };
    servers: {
        _id: string;
        name: string;
        publicIp?: string | undefined;
        /** <project>.<dnsName>.srv.internal reaches this server's replicas */
        dnsName?: string | undefined;
        /** Its agent runs scheduled restarts (0.1.22 or later) */
        runsSchedules: boolean;
    }[];
    placedOn: string[];
    replicasPerServer: number;
    /** Runs no replicas until started; takes no deploys */
    stopped?: boolean | undefined;
    autoscale?: {
        min: number;
        max: number;
        /** Target CPU per replica, as a percent of its CPU limit (else reservation) */
        cpuPercent?: number | undefined;
        /** Target memory per replica, as a percent of its memory limit (else reservation) */
        memPercent?: number | undefined;
        cooldownSec: number;
    } | undefined;
    /** The autoscaler's latest change per server */
    autoscaled?: {
        server: string;
        replicas: number;
        reason: string;
        at: string;
    }[] | undefined;
    publicPort?: number | undefined;
    volumes: {
        name: string;
        mountPath: string;
        /** S3 storage connection; the volume is local when absent */
        storage?: string | undefined;
        /** Folder in the bucket; <project-slug>/<volume> when empty */
        path?: string | undefined;
    }[];
    deployStrategy: "rolling" | "allAtOnce" | "stopFirst";
    autoDeploy: boolean;
    watchPaths?: string[] | undefined;
    cancelRunningBuild?: boolean | undefined;
    restartSchedule?: {
        cron: string;
        timezone: string;
        servers: string[];
    } | undefined;
    /** The latest scheduled restart per server */
    restarts?: {
        server: string;
        at: string;
        status: "ok" | "failed" | "skipped";
        message?: string | undefined;
    }[] | undefined;
    distribution: string;
    registry?: string | undefined;
    deployKeyPublic?: string | undefined;
    /** The pasted compose file */
    compose?: string | undefined;
    needsPrivateNetwork?: boolean | undefined;
    /** Servers that can't reach the projects this one uses */
    networkWarnings: string[];
    release?: {
        _id: string;
        number: number;
        commit?: {
            sha: string;
            message?: string | undefined;
            author?: string | undefined;
        } | undefined;
    } | undefined;
    /** The active release's containers, for logs and shells */
    containers: {
        server: string;
        serverName: string;
        name: string;
        service: string;
    }[];
    /** Private addresses: other projects in the workspace reach this one here */
    internal: {
        /** Every replica, on any server: what other projects use (one service) */
        address?: string | undefined;
        /** A compose project's services, each on the port it listens on */
        services?: {
            service: string;
            address: string;
        }[] | undefined;
        /** One server's replicas only */
        servers: {
            server: string;
            name: string;
            address: string;
        }[];
        howTo: string;
    };
    createdAt: string;
    updatedAt: string;
};
export type update$params = {
    id?: string;
};
export type update$body = {
    name?: string | undefined;
    group?: (string | null) | undefined;
    runtime?: {
        port?: (number | undefined) | undefined;
        healthcheckPath?: (string | undefined) | undefined;
        command?: (string[] | undefined) | undefined;
        cpuLimit?: (number | undefined) | undefined;
        memLimitMb?: (number | undefined) | undefined;
        cpuReserve?: number | undefined;
        memReserveMb?: number | undefined;
        healthTimeoutSec?: number | undefined;
    } | undefined;
    servers?: string[] | undefined;
    replicasPerServer?: number | undefined;
    autoscale?: ({
        min: number;
        max: number;
        /** Target CPU per replica, as a percent of its CPU limit (else reservation) */
        cpuPercent?: number | undefined;
        /** Target memory per replica, as a percent of its memory limit (else reservation) */
        memPercent?: number | undefined;
        cooldownSec?: number;
    } | null) | undefined;
    publicPort?: (number | null) | undefined;
    deployStrategy?: ("rolling" | "allAtOnce" | "stopFirst") | undefined;
    autoDeploy?: boolean | undefined;
    watchPaths?: string[] | undefined;
    cancelRunningBuild?: boolean | undefined;
    restartSchedule?: ({
        cron: string;
        timezone: string;
        /** Only on these of the project's servers; all when empty */
        servers?: string[];
    } | null) | undefined;
    needsPrivateNetwork?: boolean | undefined;
    distribution?: ("auto" | "perServer" | "registry") | undefined;
    registry?: (string | null) | undefined;
    branch?: string | undefined;
    templateVersion?: number | undefined;
    templateInputs?: {
        [K in string]: string | number | boolean;
    } | undefined;
    template?: string | undefined;
    compose?: string | undefined;
    volumes?: {
        name: string;
        mountPath: string;
        /** S3 storage connection; the volume is local when absent */
        storage?: string | undefined;
        /** Folder in the bucket; <project-slug>/<volume> when empty */
        path?: string | undefined;
    }[] | undefined;
    acknowledgeVolumeRisk?: boolean | undefined;
};
export type update$return = {
    /** Servers, volumes or the template changed: deploy to apply them */
    redeploy: boolean;
};
export type del$params = {
    id?: string;
};
export type deployProject$params = {
    id?: string;
};
export type deployProject$body = {
    noCache?: boolean;
    /** Branch or commit; the project's branch by default */
    ref?: string | undefined;
};
export type deployProject$return = {
    deployment: string;
};
export type rollbackProject$params = {
    id?: string;
};
export type rollbackProject$body = {
    release?: string;
};
export type rollbackProject$return = {
    deployment: string;
};
export type restartProject$params = {
    id?: string;
};
export type restartProject$return = {
    deployment: string;
};
export type setStoppedProject$params = {
    id?: string;
};
export type setStoppedProject$body = {
    stopped: boolean;
};
export type clearCache$params = {
    id?: string;
};
export type releases$params = {
    id?: string;
};
export type releases$return = {
    _id: string;
    number: number;
    commit?: {
        sha: string;
        message?: string | undefined;
        author?: string | undefined;
    } | undefined;
    image?: string | undefined;
    active: boolean;
    createdAt: string;
}[];
export type reach$params = {
    id?: string;
};
export type reach$return = {
    checkedAt: string;
    ingress: {
        hostname?: string | undefined;
        ipv4: string[];
        /** This control plane's Traefik polls its routes */
        traefik: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
    };
    healthcheckPath?: string | undefined;
    publicPort?: number | undefined;
    domains: {
        _id: string;
        hostname: string;
        appDomain: boolean;
        status: string;
        /** Served from this server only */
        server?: string | undefined;
        /** Asks for a login */
        login?: boolean | undefined;
        dns: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        certificate: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        /** Traefik routes the hostname */
        route: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        /** https://<hostname> over the internet */
        https: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
    }[];
    servers: {
        _id: string;
        name: string;
        online: boolean;
        publicIp?: string | undefined;
        /** Traefik sends visitors to this server */
        route: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        tunnel: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        /** The server's edge proxy (Caddy) */
        edge: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        app: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        };
        publicPort?: {
            state: "ok" | "warning" | "failed" | "skipped";
            detail?: string | undefined;
        } | undefined;
    }[];
};
export type deployments$params = {
    id?: string;
};
export type deployments$query = {
    page?: number;
};
export type deployments$return = {
    _id: string;
    status: "queued" | "building" | "deploying" | "healthy" | "failed" | "cancelled";
    trigger: "manual" | "push" | "rollback" | "restart";
    strategy: "rolling" | "allAtOnce" | "stopFirst";
    releaseNumber?: number | undefined;
    commit?: {
        sha: string;
        message?: string | undefined;
        author?: string | undefined;
    } | undefined;
    noCache: boolean;
    errorSummary?: string | undefined;
    createdAt: string;
    startedAt?: string | undefined;
    finishedAt?: string | undefined;
    durationMs?: number | undefined;
}[];
export type deployment$params = {
    deployment?: string;
};
export type deployment$return = {
    _id: string;
    status: "queued" | "building" | "deploying" | "healthy" | "failed" | "cancelled";
    trigger: "manual" | "push" | "rollback" | "restart";
    strategy: "rolling" | "allAtOnce" | "stopFirst";
    releaseNumber?: number | undefined;
    commit?: {
        sha: string;
        message?: string | undefined;
        author?: string | undefined;
    } | undefined;
    noCache: boolean;
    errorSummary?: string | undefined;
    createdAt: string;
    startedAt?: string | undefined;
    finishedAt?: string | undefined;
    durationMs?: number | undefined;
    project: string;
    distribution?: string | undefined;
    servers: {
        _id: string;
        name: string;
        build?: ("running" | "done" | "failed") | undefined;
        buildError?: string | undefined;
        buildMs?: number | undefined;
        rollout?: ("pending" | "applying" | "healthy" | "failed") | undefined;
    }[];
    phase?: ("rolling" | "prepare" | "switch") | undefined;
};
export type cancelDeployment$params = {
    deployment?: string;
};

export const projectsModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        list$return: list$return,
        create$body: create$body,
        create$return: create$return,
        placementInfo$return: placementInfo$return,
        get$params: get$params,
        get$return: get$return,
        update$params: update$params,
        update$body: update$body,
        update$return: update$return,
        del$params: del$params,
        deployProject$params: deployProject$params,
        deployProject$body: deployProject$body,
        deployProject$return: deployProject$return,
        rollbackProject$params: rollbackProject$params,
        rollbackProject$body: rollbackProject$body,
        rollbackProject$return: rollbackProject$return,
        restartProject$params: restartProject$params,
        restartProject$return: restartProject$return,
        setStoppedProject$params: setStoppedProject$params,
        setStoppedProject$body: setStoppedProject$body,
        clearCache$params: clearCache$params,
        releases$params: releases$params,
        releases$return: releases$return,
        reach$params: reach$params,
        reach$return: reach$return,
        deployments$params: deployments$params,
        deployments$query: deployments$query,
        deployments$return: deployments$return,
        deployment$params: deployment$params,
        deployment$return: deployment$return,
        cancelDeployment$params: cancelDeployment$params,
    };

    const methods = {
        type,
        list(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<list$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "list");

            const method = "get";
            const toPath = compile("projects/api/");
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
            sdk.checkPermission("projects", "create");

            const method = "post";
            const toPath = compile("projects/api/");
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
        placementInfo(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<placementInfo$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "placementInfo");

            const method = "get";
            const toPath = compile("projects/api/placement");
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
            sdk.checkPermission("projects", "get");

            const method = "get";
            const toPath = compile("projects/api/:id");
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
            sdk.checkPermission("projects", "update");

            const method = "patch";
            const toPath = compile("projects/api/:id");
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
            sdk.checkPermission("projects", "del");

            const method = "delete";
            const toPath = compile("projects/api/:id");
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
        deployProject(data: {
        params: deployProject$params,
        query?: undefined,
        body: deployProject$body,
    } & TRequestOptions<deployProject$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "deployProject");

            const method = "post";
            const toPath = compile("projects/api/:id/deploy");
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
        rollbackProject(data: {
        params: rollbackProject$params,
        query?: undefined,
        body: rollbackProject$body,
    } & TRequestOptions<rollbackProject$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "rollbackProject");

            const method = "post";
            const toPath = compile("projects/api/:id/rollback");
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
        restartProject(data: {
        params: restartProject$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<restartProject$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "restartProject");

            const method = "post";
            const toPath = compile("projects/api/:id/restart");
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
        setStoppedProject(data: {
        params: setStoppedProject$params,
        query?: undefined,
        body: setStoppedProject$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "setStoppedProject");

            const method = "put";
            const toPath = compile("projects/api/:id/stopped");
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
        clearCache(data: {
        params: clearCache$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "clearCache");

            const method = "post";
            const toPath = compile("projects/api/:id/clearCache");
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
        releases(data: {
        params: releases$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<releases$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "releases");

            const method = "get";
            const toPath = compile("projects/api/:id/releases");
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
        reach(data: {
        params: reach$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<reach$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "reach");

            const method = "get";
            const toPath = compile("projects/api/:id/reach");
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
        deployments(data: {
        params: deployments$params,
        query: deployments$query,
        body?: undefined,
    } & TRequestOptions<deployments$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "deployments");

            const method = "get";
            const toPath = compile("projects/api/:id/deployments");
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
        deployment(data: {
        params: deployment$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<deployment$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "deployment");

            const method = "get";
            const toPath = compile("projects/api/deployments/:deployment");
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
        cancelDeployment(data: {
        params: cancelDeployment$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("projects", "cancelDeployment");

            const method = "post";
            const toPath = compile("projects/api/deployments/:deployment/cancel");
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

    (methods.list as any).__scope = "projects";
    (methods.create as any).__scope = "projects";
    (methods.placementInfo as any).__scope = "projects";
    (methods.get as any).__scope = "projects";
    (methods.update as any).__scope = "projects";
    (methods.del as any).__scope = "projects";
    (methods.deployProject as any).__scope = "projects";
    (methods.rollbackProject as any).__scope = "projects";
    (methods.restartProject as any).__scope = "projects";
    (methods.setStoppedProject as any).__scope = "projects";
    (methods.clearCache as any).__scope = "projects";
    (methods.releases as any).__scope = "projects";
    (methods.reach as any).__scope = "projects";
    (methods.deployments as any).__scope = "projects";
    (methods.deployment as any).__scope = "projects";
    (methods.cancelDeployment as any).__scope = "projects";

    sdk["_moduleGroup"].set(methods, "Applications");


    return methods;
};