import z from "zod";
import { templateModel } from "@/schemas/build/template.ts";
import type { ObjectId } from "mongodb";
import { Router } from "@/core/http/router.ts";
import { payments } from "@/lib/services.ts";
import { bodyAsJson, paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { networkWarnings } from "@/lib/network/network.ts";
import { Response } from "@/core/http/response.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import {
  createProject,
  deleteProject,
  getProject,
  openCompose,
  placement,
  setStopped,
  updateProject,
} from "@/lib/deploy/projects.ts";
import {
  cancel,
  clearBuildCache,
  deploy,
  expireStale,
  restart,
  rollback,
} from "@/lib/deploy/deployments.ts";
import {
  $deployStrategy,
  $projectAutoscale,
  $projectInput,
  $projectRuntime,
  $projectSource,
  $projectUpdate,
  $projectVolume,
  internalName,
  projectModel,
  workloadName,
} from "@/schemas/applications/project.ts";
import {
  $commit,
  deploymentModel,
  releaseModel,
} from "@/schemas/applications/deployment.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { projectReach } from "@/lib/domains/reach.ts";
import { runsSchedules } from "@/lib/deploy/specs.ts";
import {
  accessIn,
  onlyIds,
  P_DEPLOY,
  projectFlags,
  projectIds,
  serverIds,
  USE,
} from "@/lib/access/access.ts";

/**
 * Where other projects reach this one (PLAN §8.2, §8.3): the names the agents
 * serve (`internalName`, as in the spec), so an assistant can wire projects
 * together without building them itself.
 */
function internalAddresses(
  project: {
    slug: string;
    runtime: { port?: number | null };
    placedOn: ObjectId[];
  },
  services: string[] | undefined,
  servers: { _id: ObjectId; name: string; dnsName?: string }[],
) {
  // Before its first deploy a project is one service, the app.
  const names = services?.length ? services : ["app"];
  const single = names.length === 1;
  const port = single && project.runtime.port ? `:${project.runtime.port}` : "";
  const name = (service: string, dnsName?: string) =>
    internalName(project.slug, names.length, service, dnsName) + port;
  return {
    ...(single ? { address: name(names[0]) } : {
      services: names.map((service) => ({ service, address: name(service) })),
    }),
    servers: project.placedOn.flatMap((id) => {
      const s = servers.find((d) => d._id.equals(id));
      return s?.dnsName
        ? [{
          server: id.toHexString(),
          name: s.name,
          address: name(names[0], s.dnsName),
        }]
        : [];
    }),
    howTo:
      `Another project in this workspace reaches it at its address, from any of the workspace's servers over the private network: put it in that project's variables (e.g. API_URL=http://${
        name(names[0])
      }), or reference one of this project's variables as \${{${project.slug}.KEY}}. networkWarnings (on the other project) says when its servers can't reach this one's.`,
  };
}

/** Projects and their deployments (PLAN §9.3, §10, §15.6). */
export default new Router("/api", function projects(router) {
  const $params = z.object({ id: $objectId });
  const $deploymentParams = z.object({ deployment: $objectId });
  const $status = z.enum(["new", "deploying", "running", "failed"]);
  const $deploymentStatus = z.enum([
    "queued",
    "building",
    "deploying",
    "healthy",
    "failed",
    "cancelled",
  ]);

  const names = async (ids: ObjectId[]) =>
    new Map(
      (await serverModel.find({ _id: { $in: ids } }, {
        projection: { name: 1 },
      }).toArray())
        .map((s) => [s._id.toHexString(), s.name]),
    );

  router.get("/", function list() {
    const $return = z.array(z.object({
      _id: z.string(),
      name: z.string(),
      slug: z.string(),
      kind: z.enum(["app", "service"]),
      group: z.string().optional().describe("Its folder (project group)"),
      status: $status,
      stopped: z.boolean().optional(),
      source: z.string().describe("Short description, e.g. acme/shop@main"),
      sourceType: z.enum(["github", "git", "image", "template", "compose"]),
      servers: z.number(),
      serverNames: z.array(z.string()).describe(
        "Where it runs now, else where its next deploy places it",
      ),
      template: z.object({ _id: z.string(), name: z.string() }).optional()
        .describe("Its app class for capacity footprints (PLAN §7.1)"),
      runtime: z.object({ cpuReserve: z.number(), memReserveMb: z.number() }),
      publicPort: z.number().optional(),
      release: z.number().optional(),
      lastDeployment: z.object({
        status: $deploymentStatus,
        createdAt: z.string(),
        commit: $commit.optional(),
      }).optional(),
      updatedAt: z.string(),
    }));

    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const { tenant } = await withTenant(req);
        // Members list only the projects they see (PLAN §32.8).
        const visible = onlyIds(projectIds(await accessIn(req)));
        const projects = await projectModel.find({
          tenant: tenant._id,
          ...visible,
        }, {
          projection: { deployKeyEnc: 0 },
          sort: { name: 1 },
          limit: 500,
        }).toArray();
        const ids = projects.map((p) => p._id);
        const where = (p: (typeof projects)[number]) =>
          p.placedOn.length ? p.placedOn : p.servers;
        const [latest, releases, templates, serverNames] = await Promise.all([
          deploymentModel.aggregate<
            { _id: ObjectId; status: string; createdAt: Date; commit?: unknown }
          >([
            { $match: { project: { $in: ids } } },
            // The `projectHistory` index's order: no in-memory sort.
            { $sort: { project: 1, createdAt: -1 } },
            {
              $group: {
                _id: "$project",
                status: { $first: "$status" },
                createdAt: { $first: "$createdAt" },
                commit: { $first: "$commit" },
              },
            },
          ]).toArray(),
          releaseModel.find(
            {
              _id: {
                $in: projects.flatMap((p) =>
                  p.activeRelease ? [p.activeRelease] : []
                ),
              },
            },
            { projection: { number: 1 } },
          ).toArray(),
          templateModel.find({
            _id: {
              $in: projects.flatMap((p) =>
                p.template ? [p.template.template] : []
              ),
            },
          }, { projection: { name: 1 } }).toArray(),
          names(projects.flatMap(where)),
        ]);

        return Response.json(projects.map((p) => {
          const template = p.template &&
            templates.find((x) => x._id.equals(p.template!.template));
          const last = latest.find((d) => d._id.equals(p._id));
          return {
            _id: p._id,
            name: p.name,
            slug: p.slug,
            kind: p.kind,
            group: p.group,
            status: p.status,
            ...(p.stopped ? { stopped: true } : {}),
            source: p.source.type === "github"
              ? `${p.source.repo}@${p.source.branch}`
              : p.source.type === "git"
              ? `${p.source.url}@${p.source.branch}`
              : p.source.type === "image"
              ? p.source.image
              : p.source.type === "compose"
              ? "compose file"
              : "template",
            sourceType: p.source.type,
            servers: p.servers.length,
            serverNames: where(p).map((s) =>
              serverNames.get(s.toHexString()) ?? "Removed server"
            ),
            ...(template
              ? { template: { _id: template._id, name: template.name } }
              : {}),
            runtime: {
              cpuReserve: p.runtime.cpuReserve,
              memReserveMb: p.runtime.memReserveMb,
            },
            publicPort: p.publicPort,
            release: releases.find((r) => r._id.equals(p.activeRelease!))
              ?.number,
            ...(last
              ? {
                lastDeployment: {
                  status: last.status,
                  createdAt: last.createdAt,
                  commit: last.commit,
                },
              }
              : {}),
            updatedAt: p.updatedAt,
          };
        }));
      },
    };
  });

  router.get("/placement", function placementInfo() {
    const $return = z.array(z.object({
      server: z.string(),
      name: z.string(),
      rented: z.boolean(),
      labels: z.record(z.string(), z.string()),
      online: z.boolean(),
      expectedOff: z.enum(["stopped", "schedule"]).optional().describe(
        "A cloud machine off on purpose (PLAN §33.6)",
      ),
      cantStartContainers: z.boolean().optional().describe(
        "Its container check failed (PLAN §36.3)",
      ),
      cpuCores: z.number(),
      memoryMb: z.number(),
      cpuReserved: z.number(),
      memReservedMb: z.number(),
      cpuFree: z.number(),
      memFreeMb: z.number(),
      publicPorts: z.array(z.number()),
    }));

    return {
      shape: () => ({ return: $return }),
      // Members pick from the servers they may put projects on (Use or Deploy).
      handler: async (req) => {
        const rows = await placement((await withTenant(req)).tenant._id);
        const ids = serverIds(await accessIn(req), USE);
        return Response.json(
          ids ? rows.filter((r) => ids.includes(String(r.server))) : rows,
        );
      },
    };
  });

  router.get("/:id", function get() {
    const $return = z.object({
      _id: z.string(),
      name: z.string(),
      slug: z.string(),
      kind: z.enum(["app", "service"]),
      group: z.string().optional(),
      status: $status,
      source: $projectSource,
      build: z.object({
        mode: z.string(),
        rootDir: z.string(),
        dockerfilePath: z.string(),
        composePath: z.string(),
      }),
      template: z.object({ template: z.string(), version: z.number() })
        .optional(),
      templateInputs: z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean()]),
      ),
      runtime: $projectRuntime,
      servers: z.array(z.object({
        _id: z.string(),
        name: z.string(),
        publicIp: z.string().optional(),
        dnsName: z.string().optional().describe(
          "<project>.<dnsName>.srv.internal reaches this server's replicas",
        ),
        runsSchedules: z.boolean().describe(
          "Its agent runs scheduled restarts (0.1.22 or later)",
        ),
      })),
      placedOn: z.array(z.string()),
      replicasPerServer: z.number(),
      stopped: z.boolean().optional().describe(
        "Runs no replicas until started; takes no deploys",
      ),
      autoscale: $projectAutoscale.optional(),
      autoscaled: z.array(z.object({
        server: z.string(),
        replicas: z.number(),
        reason: z.string(),
        at: z.string(),
      })).optional().describe("The autoscaler's latest change per server"),
      publicPort: z.number().optional(),
      volumes: z.array($projectVolume),
      deployStrategy: $deployStrategy,
      autoDeploy: z.boolean(),
      watchPaths: z.array(z.string()).optional(),
      cancelRunningBuild: z.boolean().optional(),
      restartSchedule: z.object({
        cron: z.string(),
        timezone: z.string(),
        servers: z.array(z.string()),
      }).optional(),
      restarts: z.array(z.object({
        server: z.string(),
        at: z.string(),
        status: z.enum(["ok", "failed", "skipped"]),
        message: z.string().optional(),
      })).optional().describe("The latest scheduled restart per server"),
      distribution: z.string(),
      registry: z.string().optional(),
      deployKeyPublic: z.string().optional(),
      compose: z.string().optional().describe("The pasted compose file"),
      needsPrivateNetwork: z.boolean().optional(),
      networkWarnings: z.array(z.string()).describe(
        "Servers that can't reach the projects this one uses",
      ),
      release: z.object({
        _id: z.string(),
        number: z.number(),
        commit: $commit.optional(),
      }).optional(),
      containers: z.array(z.object({
        server: z.string(),
        serverName: z.string(),
        name: z.string(),
        service: z.string(),
      })).describe("The active release's containers, for logs and shells"),
      internal: z.object({
        address: z.string().optional().describe(
          "Every replica, on any server: what other projects use (one service)",
        ),
        services: z.array(z.object({
          service: z.string(),
          address: z.string(),
        })).optional().describe(
          "A compose project's services, each on the port it listens on",
        ),
        servers: z.array(z.object({
          server: z.string(),
          name: z.string(),
          address: z.string(),
        })).describe("One server's replicas only"),
        howTo: z.string(),
      }).describe(
        "Private addresses: other projects in the workspace reach this one here",
      ),
      createdAt: z.string(),
      updatedAt: z.string(),
    });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        const project = await getProject(tenant._id, id);
        const release = project.activeRelease
          ? await releaseModel.findOne(
            { _id: project.activeRelease },
            { projection: { number: 1, commit: 1, services: 1 } },
          )
          : null;
        const serverDocs = await serverModel.find(
          { _id: { $in: [...project.servers, ...project.placedOn] } },
          {
            projection: {
              name: 1,
              dnsName: 1,
              "inventory.publicIp": 1,
              "inventory.agentVersion": 1,
            },
          },
        ).toArray();
        const serverNames = new Map(
          serverDocs.map((s) => [s._id.toHexString(), s.name]),
        );

        // Container names follow the agent's scheme: huruf-<workload>-<release>-<replica>.
        const containers = !release || project.stopped
          ? []
          : project.placedOn.flatMap((server) =>
            release.services.flatMap((service) => {
              const workload = workloadName(
                project.slug,
                release.services.length,
                service,
              );
              return Array.from(
                { length: project.replicasPerServer },
                (_, i) => ({
                  server: server.toHexString(),
                  serverName: serverNames.get(server.toHexString()) ?? "server",
                  name: `huruf-${workload}-${release.number}-${i}`,
                  service,
                }),
              );
            })
          );

        const {
          deployKeyEnc: _,
          composeEnc: ____,
          tenant: __,
          createdBy: ___,
          ...rest
        } = project as typeof project & { deployKeyEnc?: string };
        return Response.json({
          // A pasted compose file often holds passwords: for those who may change it.
          ...(project.source.type === "compose" &&
              projectFlags(await accessIn(req), project._id) & P_DEPLOY
            ? { compose: await openCompose(project) }
            : {}),
          networkWarnings: await networkWarnings(tenant._id, project._id),
          ...rest,
          servers: project.servers.map((s) => {
            const doc = serverDocs.find((d) => d._id.equals(s));
            return {
              _id: s,
              name: doc?.name ?? "Removed server",
              runsSchedules: runsSchedules(doc?.inventory.agentVersion),
              ...(doc?.dnsName ? { dnsName: doc.dnsName } : {}),
              ...(doc?.inventory.publicIp
                ? { publicIp: doc.inventory.publicIp }
                : {}),
            };
          }),
          ...(release
            ? {
              release: {
                _id: release._id,
                number: release.number,
                commit: release.commit,
              },
            }
            : {}),
          containers,
          internal: internalAddresses(project, release?.services, serverDocs),
        });
      },
    };
  });

  router.post("/", function create() {
    const $return = z.object({
      _id: z.string(),
      deployKeyPublic: z.string().optional(),
      /** With `deployNow`: the first deployment, or why it didn't start. */
      deployment: z.string().optional(),
      deployError: z.string().optional(),
    });

    return {
      shape: () => ({ body: $projectInput, return: $return }),
      handler: async (req) => {
        const input = $projectInput.parse(await bodyAsJson(req));
        const { tenant, user } = await withTenant(req);
        // A saved card first, Free included (PLAN §25.10, 4).
        await payments.requireCard(tenant._id);
        const { _id, deployKeyPublic } = await createProject({
          tenant: tenant._id,
          user: user._id,
          input,
        });
        // The project exists either way; a deploy that can't start says why.
        let first: { deployment?: string; deployError?: string } = {};
        if (input.deployNow && !deployKeyPublic) {
          first = await deploy({
            tenant: tenant._id,
            project: _id,
            user: user._id,
            trigger: "manual",
            noCache: false,
          }).then(
            (deployment) => ({ deployment: deployment.toString() }),
            async (error) => ({
              deployError: error instanceof Response
                ? await error.text()
                : (error as Error).message,
            }),
          );
        }
        return Response.json({
          _id: _id.toString(),
          deployKeyPublic,
          ...first,
        });
      },
    };
  });

  router.patch("/:id", function update() {
    const $return = z.object({
      redeploy: z.boolean().describe(
        "Servers, volumes or the template changed: deploy to apply them",
      ),
    });

    return {
      shape: () => ({ params: $params, body: $projectUpdate, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const patch = $projectUpdate.parse(await bodyAsJson(req));
        const { tenant } = await withTenant(req);
        return Response.json(
          await updateProject({ tenant: tenant._id, id, patch }),
        );
      },
    };
  });

  router.del("/:id", function del() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await deleteProject((await withTenant(req)).tenant._id, id);
        return Response.json({ ok: true });
      },
    };
  });

  router.post("/:id/deploy", function deployProject() {
    const $body = z.object({
      noCache: z.boolean().default(false),
      ref: z.string().max(255).optional().describe(
        "Branch or commit; the project's branch by default",
      ),
    });
    const $return = z.object({ deployment: z.string() });

    return {
      shape: () => ({ params: $params, body: $body, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await withTenant(req);
        const deployment = await deploy({
          tenant: tenant._id,
          project: id,
          user: user._id,
          trigger: "manual",
          ...body,
        });
        return Response.json({ deployment: deployment.toString() });
      },
    };
  });

  router.post("/:id/rollback", function rollbackProject() {
    const $body = z.object({ release: $objectId });
    const $return = z.object({ deployment: z.string() });

    return {
      shape: () => ({ params: $params, body: $body, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { release } = $body.parse(await bodyAsJson(req));
        const { tenant, user } = await withTenant(req);
        const deployment = await rollback({
          tenant: tenant._id,
          project: id,
          release,
          user: user._id,
        });
        return Response.json({ deployment: deployment.toString() });
      },
    };
  });

  // Variables and settings changed: the live build again, no rebuild.
  router.post("/:id/restart", function restartProject() {
    const $return = z.object({ deployment: z.string() });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await withTenant(req);
        const deployment = await restart({
          tenant: tenant._id,
          project: id,
          user: user._id,
        });
        return Response.json({ deployment: deployment.toString() });
      },
    };
  });

  // Stop or start: no replicas while stopped, nothing deleted (PLAN §10).
  router.put("/:id/stopped", function setStoppedProject() {
    const $body = z.object({ stopped: z.boolean() });

    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { stopped } = $body.parse(await bodyAsJson(req));
        const { tenant } = await withTenant(req);
        await setStopped(tenant._id, id, stopped);
        return Response.json({ ok: true });
      },
    };
  });

  router.post("/:id/clearCache", function clearCache() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant, user } = await withTenant(req);
        await clearBuildCache(tenant._id, id, user._id);
        return Response.json({ ok: true });
      },
    };
  });

  router.get("/:id/releases", function releases() {
    const $return = z.array(z.object({
      _id: z.string(),
      number: z.number(),
      commit: $commit.optional(),
      image: z.string().optional(),
      active: z.boolean(),
      createdAt: z.string(),
    }));

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const project = await getProject(
          (await withTenant(req)).tenant._id,
          id,
        );
        const list = await releaseModel.find({ project: id }, {
          projection: { number: 1, commit: 1, image: 1, createdAt: 1 },
          sort: { number: -1 },
          limit: 100,
        }).toArray();
        return Response.json(list.map((r) => ({
          ...r,
          active: !!project.activeRelease?.equals(r._id),
        })));
      },
    };
  });

  const $deploymentSummary = z.object({
    _id: z.string(),
    status: $deploymentStatus,
    trigger: z.enum(["manual", "push", "rollback", "restart"]),
    strategy: $deployStrategy,
    releaseNumber: z.number().optional(),
    commit: $commit.optional(),
    noCache: z.boolean(),
    errorSummary: z.string().optional(),
    createdAt: z.string(),
    startedAt: z.string().optional(),
    finishedAt: z.string().optional(),
    durationMs: z.number().optional(),
  });

  // The reachability map (PLAN §14): every way in, hop by hop, checked live.
  router.get("/:id/reach", function reach() {
    const $hop = z.object({
      state: z.enum(["ok", "warning", "failed", "skipped"]),
      detail: z.string().optional(),
    });
    const $return = z.object({
      checkedAt: z.string(),
      ingress: z.object({
        hostname: z.string().optional(),
        ipv4: z.array(z.string()),
        traefik: $hop.describe("This control plane's Traefik polls its routes"),
      }),
      healthcheckPath: z.string().optional(),
      publicPort: z.number().optional(),
      domains: z.array(z.object({
        _id: z.string(),
        hostname: z.string(),
        appDomain: z.boolean(),
        status: z.string(),
        server: z.string().optional().describe("Served from this server only"),
        login: z.boolean().optional().describe("Asks for a login"),
        dns: $hop,
        certificate: $hop,
        route: $hop.describe("Traefik routes the hostname"),
        https: $hop.describe("https://<hostname> over the internet"),
      })),
      servers: z.array(z.object({
        _id: z.string(),
        name: z.string(),
        online: z.boolean(),
        publicIp: z.string().optional(),
        route: $hop.describe("Traefik sends visitors to this server"),
        tunnel: $hop,
        edge: $hop.describe("The server's edge proxy (Caddy)"),
        app: $hop,
        publicPort: $hop.optional(),
      })),
    });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        return Response.json(await projectReach(tenant._id, id));
      },
    };
  });

  router.get("/:id/deployments", function deployments() {
    const $query = z.object({
      page: z.coerce.number().int().min(1).max(100).default(1),
    });

    return {
      shape: () => ({
        params: $params,
        query: $query,
        return: z.array($deploymentSummary),
      }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { page } = $query.parse(queryAsJson(req));
        const { tenant } = await withTenant(req);
        await getProject(tenant._id, id);
        await expireStale(id);
        return Response.json(
          await deploymentModel.find({ project: id }, {
            projection: { builds: 0, rollout: 0, servers: 0 },
            sort: { createdAt: -1 },
            skip: (page - 1) * 20,
            limit: 20,
          }).toArray(),
        );
      },
    };
  });

  router.get("/deployments/:deployment", function deployment() {
    const $return = $deploymentSummary.extend({
      project: z.string(),
      distribution: z.string().optional(),
      servers: z.array(z.object({
        _id: z.string(),
        name: z.string(),
        build: z.enum(["running", "done", "failed"]).optional(),
        buildError: z.string().optional(),
        buildMs: z.number().optional(),
        rollout: z.enum(["pending", "applying", "healthy", "failed"])
          .optional(),
      })),
      phase: z.enum(["rolling", "prepare", "switch"]).optional(),
    });

    return {
      shape: () => ({ params: $deploymentParams, return: $return }),
      handler: async (req) => {
        const { deployment: id } = $deploymentParams.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        let d = await deploymentModel.findOne({ _id: id, tenant: tenant._id });
        if (!d) throw Response.notFound("Deployment not found");
        await expireStale(d.project);
        d = (await deploymentModel.findOne({ _id: id }))!;
        const serverNames = await names(d.servers);
        const { builds, rollout, servers, tenant: _, ...rest } = d;
        return Response.json({
          ...rest,
          phase: rollout?.phase,
          servers: servers.map((s) => {
            const build = builds.find((b) => b.server.equals(s));
            const step = rollout?.servers.find((r) => r.server.equals(s));
            return {
              _id: s,
              name: serverNames.get(s.toHexString()) ?? "Removed server",
              ...(build
                ? {
                  build: build.status,
                  buildError: build.error,
                  buildMs: build.durationMs,
                }
                : {}),
              ...(step ? { rollout: step.state } : {}),
            };
          }),
        });
      },
    };
  });

  router.post("/deployments/:deployment/cancel", function cancelDeployment() {
    return {
      shape: () => ({ params: $deploymentParams }),
      handler: async (req) => {
        const { deployment } = $deploymentParams.parse(paramsAsJson(req));
        await cancel((await withTenant(req)).tenant._id, deployment);
        return Response.json({ ok: true });
      },
    };
  });
}).group("Applications");
