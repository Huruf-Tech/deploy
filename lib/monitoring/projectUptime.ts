import { ObjectId } from "mongodb";
import { cache } from "@/core/utils/cache.ts";
import { uptimeWithin } from "@/lib/monitoring/uptime.ts";
import {
  deploymentModel,
  releaseModel,
} from "@/schemas/applications/deployment.ts";
import { domainModel } from "@/schemas/applications/domain.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import {
  projectOutageModel,
  projectUsageModel,
} from "@/schemas/monitoring/uptime.ts";

/**
 * What the uptime page, the widgets and the assistant show (PLAN §39.5),
 * computed on read from outages, domains' public checks and hourly usage.
 * A few queries for a whole workspace; cached 60 s.
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type TProjectUptime = Awaited<ReturnType<typeof report>>[number];

async function report(
  tenant: ObjectId,
  only: ObjectId[] | undefined,
  detail: boolean,
  now = new Date(),
) {
  const at = now.getTime();
  const projects = await projectModel.find({
    tenant,
    ...(only ? { _id: { $in: only } } : {}),
  }, {
    projection: {
      name: 1,
      slug: 1,
      createdAt: 1,
      stopped: 1,
      health: 1,
      servers: 1,
      activeRelease: 1,
      "runtime.cpuLimit": 1,
      "runtime.memLimitMb": 1,
    },
    sort: { name: 1 },
    limit: 500,
  }).toArray();
  const ids = projects.map((p) => p._id);
  const [outages, domains, usage, deploys, servers, releases] = await Promise
    .all([
      projectOutageModel.find({
        project: { $in: ids },
        $or: [{ to: { $exists: false } }, {
          to: { $gt: new Date(at - 90 * DAY_MS) },
        }],
      }, {
        projection: { project: 1, from: 1, to: 1, cause: 1, detail: 1 },
        sort: { from: -1 },
        limit: 5_000,
      }).toArray(),
      domainModel.find({ project: { $in: ids }, status: "active" }, {
        projection: { project: 1, hostname: 1, uptime: 1 },
        sort: { createdAt: 1 },
      }).toArray(),
      projectUsageModel.find({
        project: { $in: ids },
        hour: { $gte: new Date(at - 25 * HOUR_MS) },
      }, {
        projection: { project: 1, hour: 1, cpu: 1, mem: 1, disk: 1 },
        sort: { hour: 1 },
      }).toArray(),
      detail
        ? deploymentModel.find({ project: { $in: ids } }, {
          projection: { project: 1, status: 1, createdAt: 1, finishedAt: 1 },
          sort: { createdAt: -1 },
          limit: 50,
        }).toArray()
        : [],
      serverModel.find({ _id: { $in: projects.flatMap((p) => p.servers) } }, {
        projection: {
          "inventory.cpuCores": 1,
          "inventory.memory": 1,
          "inventory.disk": 1,
        },
      }).toArray(),
      releaseModel.find({
        _id: { $in: projects.flatMap((p) => p.activeRelease ?? []) },
      }, { projection: { services: 1 } }).toArray(),
    ]);
  const today = Math.floor(at / DAY_MS) * DAY_MS;

  return projects.map((p) => {
    const mine = outages.filter((o) => o.project.equals(p._id));
    const born = p.createdAt.getTime();
    const over = (days: number) =>
      uptimeWithin(mine, Math.max(born, at - days * DAY_MS), at);
    const site = domains.find((d) => d.project.equals(p._id) && d.uptime);
    // A project's services summed; its servers: the busiest one's replica, all its volumes.
    const hours = new Map<number, { cpu: number; mem: number; disk: number }>();
    for (const u of usage.filter((u) => u.project.equals(p._id))) {
      const h = hours.get(u.hour.getTime()) ?? { cpu: 0, mem: 0, disk: 0 };
      h.cpu = Math.max(h.cpu, u.cpu);
      h.mem = Math.max(h.mem, u.mem);
      h.disk += u.disk ?? 0;
      hours.set(u.hour.getTime(), h);
    }
    const series = [...hours].map(([hour, h]) => ({
      hour: new Date(hour),
      ...h,
    }));
    // What usage is measured against: the project's capacity, its limit
    // times its services (every service container gets it; usage is one
    // replica of each, summed). Unbounded: its largest server. Volumes have
    // no bound: its servers' disks.
    const services = releases.find((r) => r._id.equals(p.activeRelease!))
      ?.services.length || 1;
    const hosts = servers.filter((s) =>
      p.servers.some((id) => id.equals(s._id))
    );
    const largest = (k: "cpuCores" | "memory") =>
      Math.max(0, ...hosts.map((s) => s.inventory[k]));
    const limits = {
      cpu: p.runtime?.cpuLimit
        ? p.runtime.cpuLimit * services
        : largest("cpuCores"),
      mem: p.runtime?.memLimitMb
        ? p.runtime.memLimitMb * 2 ** 20 * services
        : largest("memory"),
      disk: hosts.reduce((sum, s) => sum + s.inventory.disk, 0),
    };
    const last = deploys.find((d) => d.project.equals(p._id));
    return {
      _id: p._id,
      name: p.name,
      slug: p.slug,
      status: p.stopped
        ? "stopped" as const
        : p.health?.down
        ? "down" as const
        : "up" as const,
      down: p.health?.down,
      uptime: {
        day: over(1),
        week: over(7),
        month: over(30),
        quarter: over(90),
      },
      // Oldest first; null before it existed.
      days: Array.from({ length: 90 }, (_, i) => {
        const start = today - (89 - i) * DAY_MS;
        return {
          day: new Date(start).toISOString().slice(0, 10),
          uptime: uptimeWithin(
            mine,
            Math.max(start, born),
            Math.min(start + DAY_MS, at),
          ),
        };
      }),
      incidents: mine.slice(0, detail ? 10 : 3).map((o) => ({
        from: o.from,
        to: o.to,
        cause: o.cause,
        detail: o.detail,
        ms: (o.to?.getTime() ?? at) - o.from.getTime(),
      })),
      responseMs: site?.uptime?.ms,
      checkedUrl: site ? site.hostname : undefined,
      usage: series.at(-1),
      usage24h: series,
      limits,
      lastDeploy: last
        ? { status: last.status, at: last.finishedAt ?? last.createdAt }
        : undefined,
    };
  });
}

/** Every project of the workspace (or `only` these, comma separated), cached 60 s. */
export const workspaceUptime = cache(
  (tenant: string, only: string) =>
    report(
      new ObjectId(tenant),
      only ? only.split(",").map((id) => new ObjectId(id)) : undefined,
      false,
    ),
  60_000,
);

/** One project in detail (the widget, the assistant), cached 60 s. */
export const projectUptime = cache(
  async (tenant: string, project: string) =>
    (await report(new ObjectId(tenant), [new ObjectId(project)], true))[0],
  60_000,
);
