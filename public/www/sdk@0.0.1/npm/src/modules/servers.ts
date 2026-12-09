import type { 
    TRequestOptions,
    TFilters,
    TPagination,
} from "../types.js";
import type { BaseSDK } from "../base.js";

import { compile } from "path-to-regexp";

export type moveToFolder$body = {
    servers: string[];
    group?: string | null;
};
export type moveToFolder$return = {
    moved: number;
};
export type clearCaches$return = {
    servers: number;
};
export type count$query = {
    /** Client side filters */
    filters?: TFilters | undefined;
    /** Client side sub-filters (Just a second layer of filters) */
    subFilters?: TFilters | undefined;
};
export type count$return = {
    count: number;
};
export type get$params = {
    id?: string | undefined;
};
export type get$query = TPagination;
export type get$return = {
    results: {
        name: string;
        /** Free-form key/value tags, e.g. region=eu, builder=true */
        labels: {
            [K in string]: string;
        };
        tenant: string;
        dnsName?: string | undefined;
        group?: string | undefined;
        status: "pending" | "active" | "rejected";
        identity: {
            signPublicKey: string;
            boxPublicKey: string;
            fingerprint: string;
        };
        pairingCode?: string | undefined;
        pairingExpiresAt?: Date | undefined;
        installMethod: "manual" | "ssh" | "cloud";
        provider: {
            kind: "machine" | "partition" | "rented" | "direct";
            host?: string | undefined;
            partition?: string | undefined;
            meshPort?: number | undefined;
            subscription?: string | undefined;
        };
        inventory: {
            hostname: string;
            os: string;
            arch: "amd64" | "arm64";
            cpuCores: number;
            /** Bytes */
            memory: number;
            /** Bytes */
            disk: number;
            publicIp?: string | undefined;
            privateIp?: string | undefined;
            dockerVersion?: string | undefined;
            agentVersion: string;
            /** SHA-256 of the running agent binary: compared with the published one for updates */
            agentSha256?: string | undefined;
            /** What `systemd-detect-virt` says: none on bare metal, else kvm, microsoft… */
            virtualization?: string | undefined;
        };
        resources?: {
            /** Used fraction */
            cpu: number;
            memFree: number;
            diskFree: number;
            /** Machines only (PLAN §27) */
            partitions?: {
                name: string;
                /** Docker state: running, exited… */
                state: string;
                /** Its size now: a resize changes it once applied */
                size: {
                    cpus: number;
                    memMb: number;
                    diskGb: number;
                };
                /** A resize to this size is being applied */
                resizing?: {
                    cpus: number;
                    memMb: number;
                    diskGb: number;
                } | undefined;
                /** The latest resize failed; it kept `size` */
                resizeError?: {
                    /** The size it was asked for */
                    size: {
                        cpus: number;
                        memMb: number;
                        diskGb: number;
                    };
                    error: string;
                } | undefined;
                /** CPU time used since it started */
                cpuMicros: number;
                /** Bytes it can't give back */
                memUsed: number;
                diskUsed: number;
                /** Traffic in since it was created */
                rxBytes: number;
                /** Traffic out since it was created */
                txBytes: number;
            }[] | undefined;
            /** Round trip to the control plane: the median of recent polls, its own time left out (PLAN §29) */
            rttMs?: number | undefined;
            /** Share of CPU time the hypervisor gave elsewhere: a virtual machine on a busy host */
            steal?: number | undefined;
            /** Machines: CPU used outside partitions, averaged over about an hour (PLAN §29) */
            hostCpu?: number | undefined;
            /** Machines: the latest tests */
            benchmark?: {
                /** When it ran, ISO 8601 */
                at: string;
                /** One core compressing, MB/s */
                cpuSingle: number;
                /** Every core compressing, MB/s in all */
                cpuMulti: number;
                threads: number;
                /** Copying memory, MB/s */
                memory: number;
                /** Writing to the partitions' disk, flushed, MB/s */
                diskWrite: number;
                /** A small write made durable (fsync), milliseconds */
                diskSync: number;
                /** A spinning disk, says the kernel */
                rotational?: boolean | undefined;
            } | undefined;
            reportedAt: Date;
        } | undefined;
        setup?: {
            status: "pending" | "ready" | "failed";
            dockerVersion?: string | undefined;
            checks?: {
                name: string;
                ok: boolean;
                detail: string;
            }[] | undefined;
            notes?: string[] | undefined;
            error?: string | undefined;
            updatedAt: Date;
        } | undefined;
        mesh?: {
            index: number;
            enabled: boolean;
            publicKey?: string | undefined;
            endpoint?: string | undefined;
            peers?: {
                [K in string]: boolean;
            } | undefined;
            error?: string | undefined;
            reportedAt?: Date | undefined;
        } | undefined;
        pool?: {
            status: "pending" | "ready" | "failed";
            allocatable?: {
                cpus: number;
                memMb: number;
                diskGb: number;
            } | undefined;
            error?: string | undefined;
            updatedAt: Date;
            rent?: {
                enabled: boolean;
                autoAccept: boolean;
                prices: {
                    vcpu: number;
                    memGb: number;
                    diskGb: number;
                    whole?: number | undefined;
                    trafficGb: number;
                };
            } | undefined;
            accepting?: boolean | undefined;
            monthlyCost?: number | undefined;
            sysbox?: {
                /** 0.7.2 */
                version?: string | undefined;
                update?: {
                    to: string;
                    status: "queued" | "updating" | "done" | "failed" | "stopped";
                    queuedAt: Date;
                    startedAt?: Date | undefined;
                    finishedAt?: Date | undefined;
                    error?: string | undefined;
                    rolledBack?: boolean | undefined;
                    by?: string | undefined;
                    auto?: boolean | undefined;
                } | undefined;
                window?: {
                    day: number;
                    minute: number;
                    timezone: string;
                } | undefined;
            } | undefined;
        } | undefined;
        health?: {
            containers?: {
                ok: boolean;
                error?: string | undefined;
                at: Date;
            } | undefined;
        } | undefined;
        region?: {
            country?: string | undefined;
            ip: string;
            at: Date;
        } | undefined;
        cloud?: {
            connection: string;
            provider: "aws";
            region: string;
            instanceId: string;
            instanceType: string;
            arch: "amd64" | "arm64";
            launchedByUs: boolean;
            schedule?: {
                timezone: string;
                windows: {
                    days: number[];
                    from: string;
                    to: string;
                }[];
            } | undefined;
            keepUntil?: Date | undefined;
            poweredOff?: Date | undefined;
        } | undefined;
        tunnelPort?: number | undefined;
        acceptedBy?: string | undefined;
        acceptedAt?: Date | undefined;
        createdAt: Date;
        _id: string;
    }[];
};
export type update$params = {
    id: string;
};
export type update$body = {
    name?: string | undefined;
    labels?: {
        [K in string]: string;
    } | undefined;
};
export type del$params = {
    id: string;
};
export type setDnsName$params = {
    id?: string;
};
export type setDnsName$body = {
    dnsName: string;
};
export type profile$params = {
    id?: string;
};
export type profile$return = {
    /** Round trip to the control plane */
    rttMs?: number | undefined;
    /** Percent, last 30 days */
    uptime30d?: number | undefined;
    /** Percent, last 90 days */
    uptime90d?: number | undefined;
    /** CPU the hypervisor took, 0..1 */
    steal?: number | undefined;
    virtualization?: string | undefined;
    /** 0..100, machines */
    rating?: number | undefined;
    tier?: ("Basic" | "Standard" | "Performance") | undefined;
    disk?: ("NVMe" | "SSD" | "HDD") | undefined;
    benchmarkAt?: string | undefined;
    /** CPU used outside partitions, 0..1, machines */
    hostCpu?: number | undefined;
    /** Can be rented whole: nothing else runs on it */
    dedicated?: boolean | undefined;
    /** Why it can't, if not */
    notDedicated?: string | undefined;
};
export type partitions$params = {
    id?: string;
};
export type partitions$return = {
    name: string;
    /** Reported by the machine */
    size?: {
        cpus: number;
        memMb: number;
        diskGb: number;
    } | undefined;
    state?: string | undefined;
    memUsed?: number | undefined;
    diskUsed?: number | undefined;
    server?: {
        _id: string;
        name: string;
    } | undefined;
    /** Its agent hasn't joined yet */
    joining: boolean;
    /** A rental on the platform's machine (PLAN §28) */
    rented?: {
        tenant: string;
        plan: string;
    } | undefined;
    /** The machine doesn't report it yet */
    creating?: boolean | undefined;
    /** Why creating it failed */
    error?: string | undefined;
    /** Its server's name to be */
    label?: string | undefined;
}[];
export type createPartition$params = {
    id?: string;
};
export type createPartition$body = {
    /** The server's name */
    name?: string | undefined;
    size: {
        cpus: number;
        memMb: number;
        diskGb: number;
    };
};
export type createPartition$return = {
    name: string;
};
export type resizePartition$params = {
    id?: string;
    name: string;
};
export type resizePartition$body = {
    size: {
        cpus: number;
        memMb: number;
        diskGb: number;
    };
};
export type removePartition$params = {
    id?: string;
    name: string;
};
export type removePartition$return = {
    /** The machine's partition.remove */
    command: string;
};
export type agentRelease$return = {
    /** arch -> SHA-256 */
    sums: {
        [K in string]: string;
    };
};
export type updateAgent$params = {
    id?: string;
};
export type sysboxRelease$return = {
    version: string;
};
export type setSysboxWindow$params = {
    id?: string;
};
export type setSysboxWindow$body = {
    /** 0 is Sunday */
    day: number;
    /** From midnight */
    minute: number;
    timezone: string;
};
export type updateSysbox$params = {
    id?: string;
};
export type reboot$params = {
    id?: string;
};
export type reboot$return = {
    command: string;
};
export type accept$params = {
    id?: string;
};
export type accept$body = {
    pairingCode: string;
    /** Run apps on this machine itself, never partitions (PLAN §27.6) */
    direct?: boolean | undefined;
};
export type reject$params = {
    id?: string;
};
export type prepare$params = {
    id?: string;
};
export type prepare$return = {
    command: string;
    seq: number;
};
export type ping$params = {
    id?: string;
};
export type ping$return = {
    command: string;
    seq: number;
};
export type cleanup$params = {
    id?: string;
};
export type cleanup$body = {
    dryRun: boolean;
    removeSysbox?: boolean;
};
export type cleanup$return = {
    command: string;
};
export type command$params = {
    id?: string;
    command?: string;
};
export type command$return = {
    status: "pending" | "delivered" | "done" | "failed";
    result?: {
        [K in string]: unknown;
    } | undefined;
    error?: string | undefined;
};
export type bootstrap$body = {
    host: string;
    port?: number;
    username: string;
    password?: string | undefined;
    privateKey?: string | undefined;
    passphrase?: string | undefined;
    /** Run apps on this machine itself, never partitions (PLAN §27.6) */
    direct?: boolean | undefined;
};
export type bootstrap$return = {
    session: string;
};
export type bootstrapProgress$params = {
    id?: string;
};
export type bootstrapProgress$return = {
    status: "installing" | "registered" | "online" | "failed";
    steps: {
        at: string;
        message: string;
    }[];
    error?: string | undefined;
    server?: string | undefined;
};
export type installCommand$return = {
    command: string;
};
export type liveness$return = {
    server: string;
    online: boolean;
    lastSeenAt: string;
    offlineSince?: string | undefined;
    /** A cloud machine off on purpose (PLAN §33.6): not an outage */
    expectedOff?: ("stopped" | "schedule") | undefined;
}[];

export const serversModule = (sdk: typeof BaseSDK) => {
    const type = {} as unknown as {
        moveToFolder$body: moveToFolder$body,
        moveToFolder$return: moveToFolder$return,
        clearCaches$return: clearCaches$return,
        count$query: count$query,
        count$return: count$return,
        get$params: get$params,
        get$query: get$query,
        get$return: get$return,
        update$params: update$params,
        update$body: update$body,
        del$params: del$params,
        setDnsName$params: setDnsName$params,
        setDnsName$body: setDnsName$body,
        profile$params: profile$params,
        profile$return: profile$return,
        partitions$params: partitions$params,
        partitions$return: partitions$return,
        createPartition$params: createPartition$params,
        createPartition$body: createPartition$body,
        createPartition$return: createPartition$return,
        resizePartition$params: resizePartition$params,
        resizePartition$body: resizePartition$body,
        removePartition$params: removePartition$params,
        removePartition$return: removePartition$return,
        agentRelease$return: agentRelease$return,
        updateAgent$params: updateAgent$params,
        sysboxRelease$return: sysboxRelease$return,
        setSysboxWindow$params: setSysboxWindow$params,
        setSysboxWindow$body: setSysboxWindow$body,
        updateSysbox$params: updateSysbox$params,
        reboot$params: reboot$params,
        reboot$return: reboot$return,
        accept$params: accept$params,
        accept$body: accept$body,
        reject$params: reject$params,
        prepare$params: prepare$params,
        prepare$return: prepare$return,
        ping$params: ping$params,
        ping$return: ping$return,
        cleanup$params: cleanup$params,
        cleanup$body: cleanup$body,
        cleanup$return: cleanup$return,
        command$params: command$params,
        command$return: command$return,
        bootstrap$body: bootstrap$body,
        bootstrap$return: bootstrap$return,
        bootstrapProgress$params: bootstrapProgress$params,
        bootstrapProgress$return: bootstrapProgress$return,
        installCommand$return: installCommand$return,
        liveness$return: liveness$return,
    };

    const methods = {
        type,
        moveToFolder(data: {
        params?: undefined,
        query?: undefined,
        body: moveToFolder$body,
    } & TRequestOptions<moveToFolder$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "moveToFolder");

            const method = "post";
            const toPath = compile("servers/api/moveToFolder");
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
        clearCaches(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<clearCaches$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "clearCaches");

            const method = "post";
            const toPath = compile("servers/api/clearCaches");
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
        count(data: {
        params?: undefined,
        query: count$query,
        body?: undefined,
    } & TRequestOptions<count$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "count");

            const method = "get";
            const toPath = compile("servers/api/count");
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
        query: get$query,
        body?: undefined,
    } & TRequestOptions<get$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "get");

            const method = "get";
            const toPath = compile("servers/api{/:id}");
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
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "update");

            const method = "patch";
            const toPath = compile("servers/api/:id");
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
            sdk.checkPermission("servers", "del");

            const method = "delete";
            const toPath = compile("servers/api/:id");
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
        setDnsName(data: {
        params: setDnsName$params,
        query?: undefined,
        body: setDnsName$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "setDnsName");

            const method = "put";
            const toPath = compile("servers/api/:id/dnsName");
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
        profile(data: {
        params: profile$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<profile$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "profile");

            const method = "get";
            const toPath = compile("servers/api/:id/profile");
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
        partitions(data: {
        params: partitions$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<partitions$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "partitions");

            const method = "get";
            const toPath = compile("servers/api/:id/partitions");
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
        createPartition(data: {
        params: createPartition$params,
        query?: undefined,
        body: createPartition$body,
    } & TRequestOptions<createPartition$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "createPartition");

            const method = "post";
            const toPath = compile("servers/api/:id/partitions");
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
        resizePartition(data: {
        params: resizePartition$params,
        query?: undefined,
        body: resizePartition$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "resizePartition");

            const method = "patch";
            const toPath = compile("servers/api/:id/partitions/:name");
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
        removePartition(data: {
        params: removePartition$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<removePartition$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "removePartition");

            const method = "delete";
            const toPath = compile("servers/api/:id/partitions/:name");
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
        agentRelease(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<agentRelease$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "agentRelease");

            const method = "get";
            const toPath = compile("servers/api/agent/latest");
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
        updateAgent(data: {
        params: updateAgent$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "updateAgent");

            const method = "post";
            const toPath = compile("servers/api/:id/updateAgent");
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
        sysboxRelease(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<sysboxRelease$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "sysboxRelease");

            const method = "get";
            const toPath = compile("servers/api/sysbox/release");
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
        setSysboxWindow(data: {
        params: setSysboxWindow$params,
        query?: undefined,
        body: setSysboxWindow$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "setSysboxWindow");

            const method = "patch";
            const toPath = compile("servers/api/:id/sysboxWindow");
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
        updateSysbox(data: {
        params: updateSysbox$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "updateSysbox");

            const method = "post";
            const toPath = compile("servers/api/:id/updateSysbox");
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
        reboot(data: {
        params: reboot$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<reboot$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "reboot");

            const method = "post";
            const toPath = compile("servers/api/:id/reboot");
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
        accept(data: {
        params: accept$params,
        query?: undefined,
        body: accept$body,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "accept");

            const method = "post";
            const toPath = compile("servers/api/:id/accept");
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
        reject(data: {
        params: reject$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<unknown>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "reject");

            const method = "post";
            const toPath = compile("servers/api/:id/reject");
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
        prepare(data: {
        params: prepare$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<prepare$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "prepare");

            const method = "post";
            const toPath = compile("servers/api/:id/prepare");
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
        ping(data: {
        params: ping$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<ping$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "ping");

            const method = "post";
            const toPath = compile("servers/api/:id/ping");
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
        cleanup(data: {
        params: cleanup$params,
        query?: undefined,
        body: cleanup$body,
    } & TRequestOptions<cleanup$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "cleanup");

            const method = "post";
            const toPath = compile("servers/api/:id/cleanup");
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
        command(data: {
        params: command$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<command$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "command");

            const method = "get";
            const toPath = compile("servers/api/:id/commands/:command");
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
        bootstrap(data: {
        params?: undefined,
        query?: undefined,
        body: bootstrap$body,
    } & TRequestOptions<bootstrap$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "bootstrap");

            const method = "post";
            const toPath = compile("servers/api/bootstrap");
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
        bootstrapProgress(data: {
        params: bootstrapProgress$params,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<bootstrapProgress$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "bootstrapProgress");

            const method = "get";
            const toPath = compile("servers/api/bootstrap/:id");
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
        installCommand(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<installCommand$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "installCommand");

            const method = "get";
            const toPath = compile("servers/api/install/command");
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
        liveness(data?: {
        params?: undefined,
        query?: undefined,
        body?: undefined,
    } & TRequestOptions<liveness$return>) {
        return sdk.resolveAxiosResponse(async () => {
            sdk.checkPermission("servers", "liveness");

            const method = "get";
            const toPath = compile("servers/api/live/status");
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

    (methods.moveToFolder as any).__scope = "servers";
    (methods.clearCaches as any).__scope = "servers";
    (methods.count as any).__scope = "servers";
    (methods.get as any).__scope = "servers";
    (methods.update as any).__scope = "servers";
    (methods.del as any).__scope = "servers";
    (methods.setDnsName as any).__scope = "servers";
    (methods.profile as any).__scope = "servers";
    (methods.partitions as any).__scope = "servers";
    (methods.createPartition as any).__scope = "servers";
    (methods.resizePartition as any).__scope = "servers";
    (methods.removePartition as any).__scope = "servers";
    (methods.agentRelease as any).__scope = "servers";
    (methods.updateAgent as any).__scope = "servers";
    (methods.sysboxRelease as any).__scope = "servers";
    (methods.setSysboxWindow as any).__scope = "servers";
    (methods.updateSysbox as any).__scope = "servers";
    (methods.reboot as any).__scope = "servers";
    (methods.accept as any).__scope = "servers";
    (methods.reject as any).__scope = "servers";
    (methods.prepare as any).__scope = "servers";
    (methods.ping as any).__scope = "servers";
    (methods.cleanup as any).__scope = "servers";
    (methods.command as any).__scope = "servers";
    (methods.bootstrap as any).__scope = "servers";
    (methods.bootstrapProgress as any).__scope = "servers";
    (methods.installCommand as any).__scope = "servers";
    (methods.liveness as any).__scope = "servers";

    sdk["_moduleGroup"].set(methods, "Infrastructure");

    sdk["_moduleMetadata"].set(methods, {"crud":{"schema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":60,"canFilter":true},"labels":{"default":{},"description":"Free-form key/value tags, e.g. region=eu, builder=true","type":"object","propertyNames":{"type":"string","maxLength":40},"additionalProperties":{"type":"string","maxLength":80}},"tenant":{"tsType":"string","ref":"tenants"},"dnsName":{"type":"string","pattern":"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$"},"group":{"tsType":"string","ref":"serverGroups","canFilter":true},"status":{"type":"string","enum":["pending","active","rejected"],"canFilter":true},"identity":{"type":"object","properties":{"signPublicKey":{"type":"string"},"boxPublicKey":{"type":"string"},"fingerprint":{"type":"string"}},"required":["signPublicKey","boxPublicKey","fingerprint"],"additionalProperties":false},"pairingCode":{"type":"string"},"pairingExpiresAt":{"type":"string","format":"date-time"},"installMethod":{"default":"manual","canFilter":true,"type":"string","enum":["manual","ssh","cloud"]},"provider":{"default":{"kind":"machine"},"type":"object","properties":{"kind":{"type":"string","enum":["machine","partition","rented","direct"]},"host":{"tsType":"string","ref":"servers","canFilter":true},"partition":{"type":"string"},"meshPort":{"type":"integer","minimum":1,"maximum":65535},"subscription":{"tsType":"string"}},"required":["kind"],"additionalProperties":false},"inventory":{"type":"object","properties":{"hostname":{"type":"string","maxLength":255,"canFilter":true},"os":{"type":"string","maxLength":100,"canFilter":true},"arch":{"type":"string","enum":["amd64","arm64"],"canFilter":true},"cpuCores":{"type":"number","minimum":0.1},"memory":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"Bytes"},"disk":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"Bytes"},"publicIp":{"canFilter":true,"type":"string","maxLength":64},"privateIp":{"type":"string","maxLength":64},"dockerVersion":{"type":"string","maxLength":50},"agentVersion":{"type":"string","maxLength":50,"canFilter":true},"agentSha256":{"description":"SHA-256 of the running agent binary: compared with the published one for updates","type":"string","maxLength":64},"virtualization":{"description":"What `systemd-detect-virt` says: none on bare metal, else kvm, microsoft…","type":"string","maxLength":40}},"required":["hostname","os","arch","cpuCores","memory","disk","agentVersion"],"additionalProperties":false},"resources":{"type":"object","properties":{"cpu":{"type":"number","minimum":0,"maximum":1,"description":"Used fraction"},"memFree":{"type":"integer","minimum":0,"maximum":9007199254740991},"diskFree":{"type":"integer","minimum":0,"maximum":9007199254740991},"partitions":{"description":"Machines only (PLAN §27)","maxItems":200,"type":"array","items":{"type":"object","properties":{"name":{"type":"string","pattern":"^[a-z0-9]{1,12}$"},"state":{"type":"string","description":"Docker state: running, exited…"},"size":{"type":"object","properties":{"cpus":{"type":"number","minimum":0,"maximum":512},"memMb":{"type":"integer","minimum":256,"maximum":9007199254740991},"diskGb":{"type":"integer","minimum":5,"maximum":9007199254740991}},"required":["cpus","memMb","diskGb"],"additionalProperties":false,"description":"Its size now: a resize changes it once applied"},"resizing":{"description":"A resize to this size is being applied","type":"object","properties":{"cpus":{"type":"number","minimum":0,"maximum":512},"memMb":{"type":"integer","minimum":256,"maximum":9007199254740991},"diskGb":{"type":"integer","minimum":5,"maximum":9007199254740991}},"required":["cpus","memMb","diskGb"],"additionalProperties":false},"resizeError":{"description":"The latest resize failed; it kept `size`","type":"object","properties":{"size":{"type":"object","properties":{"cpus":{"type":"number","minimum":0,"maximum":512},"memMb":{"type":"integer","minimum":256,"maximum":9007199254740991},"diskGb":{"type":"integer","minimum":5,"maximum":9007199254740991}},"required":["cpus","memMb","diskGb"],"additionalProperties":false,"description":"The size it was asked for"},"error":{"type":"string","maxLength":500}},"required":["size","error"],"additionalProperties":false},"cpuMicros":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"CPU time used since it started"},"memUsed":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"Bytes it can't give back"},"diskUsed":{"type":"integer","minimum":0,"maximum":9007199254740991},"rxBytes":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"Traffic in since it was created"},"txBytes":{"type":"integer","minimum":0,"maximum":9007199254740991,"description":"Traffic out since it was created"}},"required":["name","state","size","cpuMicros","memUsed","diskUsed","rxBytes","txBytes"],"additionalProperties":false}},"rttMs":{"description":"Round trip to the control plane: the median of recent polls, its own time left out (PLAN §29)","type":"number","minimum":0},"steal":{"description":"Share of CPU time the hypervisor gave elsewhere: a virtual machine on a busy host","type":"number","minimum":0,"maximum":1},"hostCpu":{"description":"Machines: CPU used outside partitions, averaged over about an hour (PLAN §29)","type":"number","minimum":0,"maximum":1},"benchmark":{"description":"Machines: the latest tests","type":"object","properties":{"at":{"type":"string","maxLength":40,"description":"When it ran, ISO 8601"},"cpuSingle":{"type":"number","minimum":0,"description":"One core compressing, MB/s"},"cpuMulti":{"type":"number","minimum":0,"description":"Every core compressing, MB/s in all"},"threads":{"type":"integer","minimum":1,"maximum":9007199254740991},"memory":{"type":"number","minimum":0,"description":"Copying memory, MB/s"},"diskWrite":{"type":"number","minimum":0,"description":"Writing to the partitions' disk, flushed, MB/s"},"diskSync":{"type":"number","minimum":0,"description":"A small write made durable (fsync), milliseconds"},"rotational":{"description":"A spinning disk, says the kernel","type":"boolean"}},"required":["at","cpuSingle","cpuMulti","threads","memory","diskWrite","diskSync"],"additionalProperties":false},"reportedAt":{"type":"string","format":"date-time"}},"required":["cpu","memFree","diskFree","reportedAt"],"additionalProperties":false},"setup":{"type":"object","properties":{"status":{"type":"string","enum":["pending","ready","failed"]},"dockerVersion":{"type":"string"},"checks":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"ok":{"type":"boolean"},"detail":{"type":"string"}},"required":["name","ok","detail"],"additionalProperties":false}},"notes":{"type":"array","items":{"type":"string"}},"error":{"type":"string"},"updatedAt":{"type":"string","format":"date-time"}},"required":["status","updatedAt"],"additionalProperties":false},"mesh":{"type":"object","properties":{"index":{"type":"integer","minimum":1,"maximum":9007199254740991},"enabled":{"default":true,"type":"boolean"},"publicKey":{"type":"string"},"endpoint":{"type":"string"},"peers":{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{"type":"boolean"}},"error":{"type":"string"},"reportedAt":{"type":"string","format":"date-time"}},"required":["index","enabled"],"additionalProperties":false},"pool":{"type":"object","properties":{"status":{"type":"string","enum":["pending","ready","failed"]},"allocatable":{"type":"object","properties":{"cpus":{"type":"number","minimum":0,"maximum":512},"memMb":{"type":"integer","minimum":256,"maximum":9007199254740991},"diskGb":{"type":"integer","minimum":5,"maximum":9007199254740991}},"required":["cpus","memMb","diskGb"],"additionalProperties":false},"error":{"type":"string"},"updatedAt":{"type":"string","format":"date-time"},"rent":{"type":"object","properties":{"enabled":{"type":"boolean"},"autoAccept":{"default":false,"type":"boolean"},"prices":{"type":"object","properties":{"vcpu":{"type":"number","minimum":0,"maximum":1000},"memGb":{"type":"number","minimum":0,"maximum":1000},"diskGb":{"type":"number","minimum":0,"maximum":100},"whole":{"type":"number","minimum":0,"maximum":100000},"trafficGb":{"default":0,"type":"integer","minimum":0,"maximum":1000}},"required":["vcpu","memGb","diskGb","trafficGb"],"additionalProperties":false}},"required":["enabled","autoAccept","prices"],"additionalProperties":false},"accepting":{"type":"boolean"},"monthlyCost":{"type":"integer","minimum":0,"maximum":9007199254740991},"sysbox":{"type":"object","properties":{"version":{"description":"0.7.2","type":"string","maxLength":20},"update":{"type":"object","properties":{"to":{"type":"string","maxLength":20},"status":{"type":"string","enum":["queued","updating","done","failed","stopped"]},"queuedAt":{"type":"string","format":"date-time"},"startedAt":{"type":"string","format":"date-time"},"finishedAt":{"type":"string","format":"date-time"},"error":{"type":"string","maxLength":1000},"rolledBack":{"type":"boolean"},"by":{"tsType":"string"},"auto":{"type":"boolean"}},"required":["to","status","queuedAt"],"additionalProperties":false},"window":{"type":"object","properties":{"day":{"type":"integer","minimum":0,"maximum":6},"minute":{"type":"integer","minimum":0,"maximum":1439},"timezone":{"type":"string","maxLength":64}},"required":["day","minute","timezone"],"additionalProperties":false}},"additionalProperties":false}},"required":["status","updatedAt"],"additionalProperties":false},"health":{"type":"object","properties":{"containers":{"type":"object","properties":{"ok":{"type":"boolean"},"error":{"type":"string","maxLength":500},"at":{"type":"string","format":"date-time"}},"required":["ok","at"],"additionalProperties":false}},"additionalProperties":false},"region":{"type":"object","properties":{"country":{"type":"string","maxLength":2},"ip":{"type":"string"},"at":{"type":"string","format":"date-time"}},"required":["ip","at"],"additionalProperties":false},"cloud":{"type":"object","properties":{"connection":{"tsType":"string","ref":"cloudConnections"},"provider":{"type":"string","enum":["aws"]},"region":{"type":"string"},"instanceId":{"type":"string"},"instanceType":{"type":"string"},"arch":{"type":"string","enum":["amd64","arm64"]},"launchedByUs":{"type":"boolean"},"schedule":{"type":"object","properties":{"timezone":{"type":"string","maxLength":64},"windows":{"minItems":1,"maxItems":14,"type":"array","items":{"type":"object","properties":{"days":{"minItems":1,"maxItems":7,"type":"array","items":{"type":"integer","minimum":0,"maximum":6}},"from":{"type":"string","pattern":"^([01]\\d|2[0-3]):[0-5]\\d$"},"to":{"type":"string","pattern":"^([01]\\d|2[0-3]):[0-5]\\d$"}},"required":["days","from","to"],"additionalProperties":false}}},"required":["timezone","windows"],"additionalProperties":false},"keepUntil":{"type":"string","format":"date-time"},"poweredOff":{"type":"string","format":"date-time"}},"required":["connection","provider","region","instanceId","instanceType","arch","launchedByUs"],"additionalProperties":false},"tunnelPort":{"type":"integer","minimum":1,"maximum":65535},"acceptedBy":{"tsType":"string","ref":"users"},"acceptedAt":{"type":"string","format":"date-time"},"createdAt":{"canFilter":true,"type":"string","format":"date-time"}},"required":["name","labels","tenant","status","identity","installMethod","provider","inventory","createdAt"],"additionalProperties":false},"updateSchema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":60,"canFilter":true},"labels":{"default":{},"description":"Free-form key/value tags, e.g. region=eu, builder=true","type":"object","propertyNames":{"type":"string","maxLength":40},"additionalProperties":{"type":"string","maxLength":80}}},"required":["name"]}}});

    return methods;
};