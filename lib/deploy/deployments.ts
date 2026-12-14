import { tenantCreator } from "@/lib/core/tenants.ts";
import { errorText } from "@/lib/core/errors.ts";
import { changedFiles, touches, type TPushEvent } from "@/lib/github/push.ts";
import { ObjectId, type WithId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { isDuplicateKeyError } from "@/database.ts";
import { Logger } from "@/core/utils/logger.ts";
import { entitlements, rateLimiter } from "@/lib/services.ts";
import { readNumberSetting, readTextSetting } from "@/lib/core/settings.ts";
import { sealTo } from "@/lib/agents/sealing.ts";
import { issueCommand } from "@/lib/agents/commands.ts";
import { getTemplate } from "@/lib/build/templates.ts";
import { renderContent, TemplateError } from "@/lib/build/render.ts";
import {
  ComposeError,
  interpolate,
  parseCompose,
} from "@/lib/deploy/compose.ts";
import { defaultRef, sourceOf, type TCommit } from "@/lib/deploy/sources.ts";
import { refreshSpecs, sealReleaseSpec } from "@/lib/deploy/specs.ts";
import { isSecretInput, openCompose, toEnvKey } from "@/lib/deploy/projects.ts";
import { forStage, resolveVariableSet } from "@/lib/variables/variables.ts";
import { builtinRegistry, meshServers, reachable } from "@/lib/network/mesh.ts";
import { dropBuiltinImages } from "@/lib/deploy/registryCleanup.ts";
import {
  projectModel,
  type TProject,
  workloadName,
} from "@/schemas/applications/project.ts";
import {
  deploymentModel,
  releaseModel,
  type TDeployment,
  type TRelease,
  type TServiceSpec,
} from "@/schemas/applications/deployment.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { registryModel } from "@/schemas/infrastructure/serverSpec.ts";
import { onDeployFailed, onDeploySucceeded } from "@/lib/monitoring/alerts.ts";
import type { TBuildRunPayload } from "@/schemas/protocol/agent.ts";
import { keyring } from "@/lib/services.ts";
import { attackMode } from "@/lib/security/attackMode.ts";

/**
 * Deployments (PLAN §9.3, §10): queue → build → rollout → healthy or failed.
 * There is no background job: each step runs inside the request that caused
 * it (a deploy click, a build result, a workload status event), and deadlines
 * are checked whenever deployments are read.
 */

type TProjectDoc = WithId<TProject>;
type TDeploymentDoc = WithId<TDeployment>;

const ACTIVE = ["building", "deploying"] as const;

const log = {
  info: (text: string) => Logger.info(`[deploy] ${text}`),
  warn: (text: string) => Logger.warn(`[deploy] ${text}`),
};

const now = () => new Date();

/** How long a claimed deployment may take to issue its build. */
const CLAIM_MS = 10 * 60_000;

const message = (error: unknown) =>
  error instanceof Response
    ? "Request failed"
    : (error as Error)?.message?.slice(0, 480) ?? String(error);

/** Starts a deployment, or queues it behind the running one; newer queued ones supersede older. */
export async function deploy(opts: {
  tenant: ObjectId;
  project: ObjectId;
  user?: ObjectId;
  trigger: TDeployment["trigger"];
  ref?: string;
  commit?: TCommit;
  noCache?: boolean;
  release?: ObjectId;
}) {
  const project = await projectModel.findOne({
    _id: opts.project,
    tenant: opts.tenant,
  });
  if (!project) throw Response.notFound("Project not found");
  if (project.stopped) {
    throw Response.badRequest("The project is stopped: start it to deploy");
  }
  // Servers beyond the plan's quota after the grace take no deploys (PLAN §22.5).
  const throttled = await serverLeaseModel.countDocuments({
    _id: { $in: project.servers },
    throttled: true,
  });
  if (throttled) {
    throw Response.forbidden(
      "Some of these servers are beyond your plan's server limit. Upgrade, or remove servers, to deploy to them.",
    );
  }
  // A server that can't start containers fails every build at its first step
  // (PLAN §36.3): say which, now. Older agents don't report, so never block them.
  const broken = await serverModel.findOne(
    { _id: { $in: project.servers }, "health.containers.ok": false },
    { projection: { name: 1 } },
  );
  if (broken) {
    throw Response.badRequest(
      `${broken.name} can't start containers right now (Docker can't mount its layers). Restart it from its page, then deploy.`,
    );
  }

  const { limits } = await entitlements.resolve(opts.tenant);
  if (
    !await rateLimiter.hit(
      `deploys:${opts.tenant}`,
      limits.deploysPerHour,
      3_600,
    )
  ) {
    throw Response.json(
      { message: `Your plan allows ${limits.deploysPerHour} deploys per hour` },
      { status: 429 },
    );
  }

  const _id = new ObjectId();
  await deploymentModel.insertOne({
    _id,
    tenant: opts.tenant,
    project: project._id,
    trigger: opts.trigger,
    strategy: project.deployStrategy,
    status: "queued",
    servers: project.servers,
    builds: [],
    ...(opts.release ? { release: opts.release } : {}),
    ...(opts.ref ? { ref: opts.ref } : {}),
    ...(opts.commit ? { commit: opts.commit } : {}),
    noCache: !!opts.noCache,
    ...(opts.user ? { triggeredBy: opts.user } : {}),
    createdAt: now(),
  });
  // Supersede: only the newest queued deployment of a project waits.
  await deploymentModel.updateMany(
    { project: project._id, status: "queued", _id: { $ne: _id } },
    {
      $set: {
        status: "cancelled",
        finishedAt: now(),
        errorSummary: "Superseded by a newer deployment",
      },
    },
  );
  // The project's switch: its running build is cancelled rather than waited
  // for (its servers stop it, `build.cancel`), and this one starts after it.
  if (project.cancelRunningBuild) {
    const running = await deploymentModel.findOne(
      { project: project._id, status: "building" },
      { projection: { _id: 1 } },
    );
    if (running) {
      await fail(running._id, "Cancelled for a newer deployment", "cancelled");
    }
  }
  await startNext(project._id);
  return _id;
}

/** Claims the oldest queued deployment when none is running (one per project). */
export async function startNext(project: ObjectId) {
  await expireStale(project);
  const next = await deploymentModel.findOne(
    { project, status: "queued" },
    { sort: { createdAt: 1 } },
  );
  if (!next) return;
  let claimed;
  try {
    // A deadline from the start: a claim whose request dies before the build
    // is issued still expires, instead of blocking the project's queue.
    claimed = await deploymentModel.findOneAndUpdate(
      { _id: next._id, status: "queued" },
      {
        $set: {
          status: "building",
          active: true,
          startedAt: now(),
          deadlineAt: new Date(Date.now() + CLAIM_MS),
        },
      },
      { returnDocument: "after" },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) return; // another deployment is running
    throw error;
  }
  if (!claimed) return;
  try {
    await projectModel.updateOne({ _id: project }, {
      $set: { status: "deploying" },
    });
    await start(claimed);
  } catch (error) {
    await fail(next._id, message(error));
  }
}

async function start(deployment: TDeploymentDoc) {
  const project = await projectModel.findOne({ _id: deployment.project });
  if (!project) return await fail(deployment._id, "The project was deleted");

  if (deployment.trigger === "rollback") {
    const release = await releaseModel.findOne({
      _id: deployment.release,
      project: project._id,
    });
    if (!release) {
      return await fail(deployment._id, "That release is no longer kept");
    }
    await deploymentModel.updateOne({ _id: deployment._id }, {
      $set: {
        releaseNumber: release.number,
        ...(release.commit ? { commit: release.commit } : {}),
      },
    });
    return await beginRollout(deployment._id);
  }

  // A restart (PLAN §10): the live build, with the variables and settings as
  // they are now; whatever is live when it starts, not when it was asked for.
  const live = deployment.trigger === "restart" && project.activeRelease
    ? await releaseModel.findOne({ _id: project.activeRelease })
    : null;
  if (deployment.trigger === "restart") {
    if (!live) return await fail(deployment._id, "Nothing is live to restart");
    const missing = missingBuilds(live, deployment.servers);
    if (missing) return await fail(deployment._id, missing);
  }

  const source = sourceOf(project);
  const commit = live ? live.commit : deployment.commit ??
    await source.commit(project, deployment.ref ?? defaultRef(project));
  const variables = await resolveVariableSet({
    user: await tenantCreator(project.tenant),
    tenant: project.tenant,
    project: project._id,
  });
  const runtime = forStage(variables, "runtime");
  const buildEnv = forStage(variables, "build").env;

  const counter = await projectModel.findOneAndUpdate(
    { _id: project._id },
    { $inc: { releaseCounter: 1 } },
    { returnDocument: "after", projection: { releaseCounter: 1 } },
  );
  const number = counter!.releaseCounter;
  // The project id's tail keeps names unique: a project deleted and created
  // again with the same slug (and commit) would reuse release 1's name, and
  // the old project's registry cleanup would then delete the new image.
  const tag = live?.image ??
    `huruf/${project.slug}-${String(project._id).slice(-6)}:${number}${
      commit ? `-${commit.sha.slice(0, 7)}` : ""
    }`;
  const cacheKey = `${project._id}-${project.cacheEpoch}`;

  const { services, dockerfile } = await serviceSpecs(project, {
    tag,
    commit,
    cacheKey,
    runtime,
    values: Object.fromEntries(variables.map((v) => [v.key, v.value])),
  });

  const builds = !live && (project.build.mode === "template" ||
    project.build.mode === "dockerfile");
  const releaseId = new ObjectId();
  const release: TRelease = {
    tenant: project.tenant,
    project: project._id,
    number,
    ...(builds ? { image: tag } : {}),
    builtOn: [],
    // A restart runs the live release's image, wherever it is.
    ...(live
      ? {
        ...(live.image ? { image: live.image } : {}),
        ...(live.pushedImage ? { pushedImage: live.pushedImage } : {}),
        ...(live.registry ? { registry: live.registry } : {}),
        ...(live.builtinRegistry ? { builtinRegistry: true } : {}),
        builtOn: live.builtOn,
      }
      : {}),
    ...(commit ? { commit } : {}),
    specEnc: await sealReleaseSpec(project.tenant, releaseId, services),
    services: services.map((s) => s.name),
    ...(deployment.triggeredBy ? { createdBy: deployment.triggeredBy } : {}),
    createdAt: now(),
  };

  if (!builds) {
    await releaseModel.insertOne({ _id: releaseId, ...release });
    await deploymentModel.updateOne({ _id: deployment._id }, {
      $set: {
        release: releaseId,
        releaseNumber: number,
        ...(commit ? { commit } : {}),
      },
    });
    return await beginRollout(deployment._id);
  }

  // Image distribution (PLAN §8.4): external registry, else the built-in one
  // when every target reaches the primary over the mesh, else build everywhere.
  const registry = await registryFor(project);
  const builtin = !registry && deployment.servers.length > 1 &&
      project.distribution !== "perServer"
    ? await builtinFor(project.tenant, deployment.servers)
    : undefined;
  const distribution = registry
    ? "registry"
    : builtin
    ? "builtin"
    : deployment.servers.length === 1
    ? "local"
    : "perServer";
  const builders = registry || builtin
    ? [await pickBuilder(deployment.servers, builtin?.primary._id)]
    : deployment.servers;
  const name = tag.slice("huruf/".length);
  let push: TBuildRunPayload["push"];
  if (registry) {
    release.registry = registry._id;
    release.pushedImage = registry.kind === "dockerhub"
      ? `docker.io/${registry.namespace}/${name}`
      : `${registry.namespace}/${name}`;
    push = {
      image: release.pushedImage,
      registry: registry.kind === "dockerhub" ? "docker.io" : registry.url!,
      username: registry.username,
      password: await keyring.decrypt(
        { kind: "tenant", ref: registry.tenant },
        registry.secretEnc,
        `registry:${registry._id}`,
      ),
    };
  } else if (builtin) {
    release.builtinRegistry = true;
    release.pushedImage = `${builtin.host}/${name}`;
    push = {
      image: release.pushedImage,
      registry: builtin.host,
      username: builtin.username,
      password: builtin.password,
    };
  }
  await releaseModel.insertOne({ _id: releaseId, ...release });

  const noCache = deployment.noCache || !!project.noCacheNext;
  if (project.noCacheNext) {
    await projectModel.updateOne({ _id: project._id }, {
      $unset: { noCacheNext: "" },
    });
  }
  const timeoutSec = await readNumberSetting("DEPLOY_BUILD_TIMEOUT_SEC", 1_800);
  const payload: TBuildRunPayload = {
    deployment: deployment._id.toHexString(),
    project: project._id.toHexString(),
    release: number,
    repo: await source.repo(
      project,
      commit?.sha ?? deployment.ref ?? defaultRef(project)!,
    ),
    rootDir: project.build.rootDir,
    ...(dockerfile
      ? { dockerfile }
      : { dockerfilePath: project.build.dockerfilePath }),
    image: tag,
    labels: {
      "deploy.huruf.project": project._id.toHexString(),
      "deploy.huruf.release": String(number),
    },
    buildEnv,
    noCache,
    timeoutSec,
    gitImage: await readTextSetting("AGENT_GIT_IMAGE", "alpine/git:latest"),
    ...(push ? { push } : {}),
  };

  const boxKeys = await serverModel.find(
    { _id: { $in: builders } },
    { projection: { "identity.boxPublicKey": 1 } },
  ).toArray();
  const issued = [];
  for (const server of builders) {
    const key = boxKeys.find((s) =>
      s._id.equals(server)
    )!.identity.boxPublicKey;
    const { seq } = await issueCommand({
      server,
      tenant: project.tenant,
      type: "build.run",
      payload: { sealed: await sealTo(key, JSON.stringify(payload)) },
      createdBy: deployment.triggeredBy,
    });
    issued.push({ server, seq, status: "running" as const });
  }

  await deploymentModel.updateOne({ _id: deployment._id }, {
    $set: {
      release: releaseId,
      releaseNumber: number,
      distribution,
      noCache,
      builds: issued,
      deadlineAt: new Date(Date.now() + (timeoutSec + 120) * 1000),
      ...(commit ? { commit } : {}),
    },
  });
}

/**
 * The release's services: the app itself, or every compose service. Variables
 * become env and files; template inputs come from the project and, for
 * secrets, from its variables.
 */
async function serviceSpecs(project: TProjectDoc, opts: {
  tag: string;
  commit?: TCommit;
  cacheKey: string;
  runtime: { env: Record<string, string>; files: Record<string, string> };
  /** Every resolved variable by key: secret template inputs and compose `${VAR}`. */
  values: Record<string, string>;
}) {
  const appVolumes = project.volumes.map((v) => ({
    name: `huruf-${project._id}-${v.name}`,
    mountPath: v.mountPath,
    ...(v.storage
      ? { storage: v.storage, path: v.path || `${project.slug}/${v.name}` }
      : {}),
  }));
  const app = (image: string): TServiceSpec => ({
    name: "app",
    image,
    env: {
      ...(project.runtime.port ? { PORT: String(project.runtime.port) } : {}),
      ...opts.runtime.env,
    },
    files: opts.runtime.files,
    ...(project.runtime.command?.length
      ? { command: project.runtime.command }
      : {}),
    ...(project.runtime.port ? { port: project.runtime.port } : {}),
    ...(project.runtime.healthcheckPath
      ? { healthcheckPath: project.runtime.healthcheckPath }
      : {}),
    volumes: appVolumes,
  });

  const rendered = async () => {
    const { template, content } = await getTemplate(
      project.template!.template,
      project.tenant,
      project.template!.version,
    );
    const inputs: Record<string, unknown> = { ...project.templateInputs };
    for (const field of content.inputs) {
      if (isSecretInput(field)) {
        inputs[field.key] = opts.values[toEnvKey(field.key)] ?? "";
      }
    }
    try {
      return renderContent(template.kind, content, inputs, {
        cacheKey: opts.cacheKey,
      }).files;
    } catch (error) {
      if (error instanceof TemplateError) {
        throw new Error(`Template: ${error.message}`);
      }
      throw error;
    }
  };

  switch (project.build.mode) {
    case "none": {
      const source = project.source as Extract<
        TProject["source"],
        { type: "image" }
      >;
      return { services: [app(source.image)] };
    }
    case "dockerfile":
      return { services: [app(opts.tag)] };
    case "template":
      return {
        services: [app(opts.tag)],
        dockerfile: (await rendered()).Dockerfile,
      };
    case "compose": {
      const text = project.template
        ? (await rendered())["compose.yaml"]
        : project.source.type === "compose"
        ? await openCompose(project)
        : await sourceOf(project).readFile(
          project,
          opts.commit!.sha,
          project.build.composePath,
        );
      try {
        // `${VAR}` comes from the project's variables, like compose's .env.
        const resolved = interpolate(text, opts.values);
        return {
          services: parseCompose(resolved, `huruf-${project._id}-`).map((
            s,
          ): TServiceSpec => ({
            name: s.name,
            image: s.image,
            env: { ...s.env, ...opts.runtime.env },
            files: opts.runtime.files,
            ...(s.command ? { command: s.command } : {}),
            ...(s.port ? { port: s.port } : {}),
            ...(s.healthcheckCommand
              ? { healthcheckCommand: s.healthcheckCommand }
              : {}),
            volumes: s.volumes,
          })),
        };
      } catch (error) {
        if (error instanceof ComposeError) {
          throw new Error(`Compose: ${error.message}`);
        }
        throw error;
      }
    }
  }
}

async function registryFor(project: TProjectDoc) {
  if (project.distribution === "perServer") return undefined;
  const registry = project.registry
    ? await registryModel.findOne({
      _id: project.registry,
      tenant: project.tenant,
    })
    : await registryModel.findOne({ tenant: project.tenant, isDefault: true });
  if (!registry && project.distribution === "registry") {
    throw new Error(
      "This project builds once and pushes to a registry, but none is connected",
    );
  }
  return registry ?? undefined;
}

/** The built-in registry, if every target can reach the primary over the mesh. */
async function builtinFor(tenant: ObjectId, targets: ObjectId[]) {
  const servers = await meshServers(tenant);
  const registry = await builtinRegistry(tenant, servers);
  if (!registry) return undefined;
  const all = targets.every((t) => {
    const server = servers.find((s) => s._id.equals(t));
    return !!server && reachable(server, registry.primary);
  });
  return all ? registry : undefined;
}

/**
 * Where a single build runs (PLAN §8.4): a target labelled builder=true
 * (an explicit choice), else the built-in registry's server when it's
 * online (its push stays local, and it's the same server every time), else
 * the least loaded online target.
 */
async function pickBuilder(servers: ObjectId[], registryServer?: ObjectId) {
  const candidates = registryServer ? [...servers, registryServer] : servers;
  const [docs, leases] = await Promise.all([
    serverModel.find({ _id: { $in: candidates } }, {
      projection: { labels: 1, resources: 1 },
    }).toArray(),
    serverLeaseModel.find({ _id: { $in: candidates } }, {
      projection: { aliveUntil: 1 },
    }).toArray(),
  ]);
  const isOnline = (id: ObjectId) =>
    leases.some((l) => l._id.equals(id) && l.aliveUntil.getTime() > Date.now());
  const targets = docs.filter((d) => servers.some((s) => s.equals(d._id)));
  const online = targets.filter((d) => isOnline(d._id));

  const labelled = online.find((d) => d.labels?.builder === "true");
  if (labelled) return labelled._id;
  if (registryServer && isOnline(registryServer)) return registryServer;

  const pool = online.length ? online : targets;
  pool.sort((a, b) => (a.resources?.cpu ?? 1) - (b.resources?.cpu ?? 1));
  return pool[0]._id;
}

/** `build.run` results (from the events request). */
export async function onBuildResult(
  server: ObjectId,
  seq: number,
  outcome: { ok: boolean; result?: Record<string, unknown>; error?: string },
) {
  const deployment = await deploymentModel.findOneAndUpdate(
    { status: "building", builds: { $elemMatch: { server, seq } } },
    {
      $set: {
        "builds.$.status": outcome.ok ? "done" : "failed",
        ...(outcome.error
          ? { "builds.$.error": outcome.error.slice(0, 480) }
          : {}),
        ...(typeof outcome.result?.durationMs === "number"
          ? { "builds.$.durationMs": outcome.result.durationMs }
          : {}),
      },
    },
    { returnDocument: "after" },
  );
  if (!deployment) return;

  if (!outcome.ok) {
    const name =
      (await serverModel.findOne({ _id: server }, { projection: { name: 1 } }))
        ?.name;
    return await fail(
      deployment._id,
      `Build failed on ${name ?? "a server"}: ${
        outcome.error ?? "unknown error"
      }`,
    );
  }
  if (deployment.builds.some((b) => b.status !== "done")) return;

  // Generic Git: the builder resolved the branch, so the commit arrives with the result.
  const result = outcome.result ?? {};
  const commit = !deployment.commit && typeof result.commit === "string"
    ? {
      sha: result.commit,
      ...(typeof result.message === "string"
        ? { message: result.message.slice(0, 300) }
        : {}),
      ...(typeof result.author === "string" ? { author: result.author } : {}),
    }
    : undefined;
  await releaseModel.updateOne({ _id: deployment.release }, {
    $set: {
      builtOn: deployment.builds.map((b) => b.server),
      ...(commit ? { commit } : {}),
    },
  });
  if (commit) {
    await deploymentModel.updateOne({ _id: deployment._id }, {
      $set: { commit },
    });
  }
  await beginRollout(deployment._id);
}

const stepSeconds = async (project: ObjectId) => {
  const doc = await projectModel.findOne({ _id: project }, {
    projection: { "runtime.healthTimeoutSec": 1 },
  });
  return (doc?.runtime.healthTimeoutSec ?? 120) + 120;
};

/** Rolling and stop-first go server by server; all at once prepares every server first. */
async function beginRollout(id: ObjectId) {
  const deployment = await deploymentModel.findOne({ _id: id });
  if (!deployment) return;
  const phase = deployment.strategy === "allAtOnce" ? "prepare" : "rolling";
  const servers = deployment.servers.map((server, i) => ({
    server,
    state: phase === "prepare" || i === 0
      ? "applying" as const
      : "pending" as const,
    healthy: [] as string[],
  }));
  const step = await stepSeconds(deployment.project);

  await deploymentModel.updateOne({ _id: id }, {
    $set: {
      status: "deploying",
      rollout: { phase, servers },
      deadlineAt: new Date(
        Date.now() + step * 1000 * (phase === "prepare" ? 2 : servers.length),
      ),
    },
  });
  await applyTo(
    id,
    servers.filter((s) => s.state === "applying").map((s) => s.server),
  );
}

/** Pushes new specs to these servers and records the versions statuses must reach. */
async function applyTo(id: ObjectId, servers: ObjectId[]) {
  const versions = await refreshSpecs(servers);
  for (const server of servers) {
    const version = versions.get(server.toHexString());
    if (version === undefined) {
      return await fail(id, "A target server is no longer active");
    }
    await deploymentModel.updateOne(
      { _id: id },
      { $set: { "rollout.servers.$[s].specVersion": version } },
      { arrayFilters: [{ "s.server": server }] },
    );
  }
}

/** `workload.status` events: advance the rollout (PLAN §10). */
export async function onWorkloadStatus(
  server: ObjectId,
  status: {
    version: number;
    project: string;
    workload: string;
    release: number;
    state: string;
    error?: string;
  },
) {
  if (status.state === "starting" || !ObjectId.isValid(status.project)) return;
  const project = new ObjectId(status.project);
  const deployment = await deploymentModel.findOne({
    project,
    status: "deploying",
    releaseNumber: status.release,
    rollout: { $exists: true },
  });
  const step = deployment?.rollout?.servers.find((s) =>
    s.server.equals(server)
  );
  if (
    !deployment || !step || step.state !== "applying" ||
    status.version < (step.specVersion ?? Infinity)
  ) {
    return;
  }

  if (status.state === "failed") {
    const error = status.error ?? "the new release didn't become healthy";
    await deploymentModel.updateOne({ _id: deployment._id }, {
      $set: {
        "rollout.servers.$[s].state": "failed",
        "rollout.servers.$[s].error": error.slice(0, 4_000),
      },
    }, { arrayFilters: [{ "s.server": server }] });
    const name =
      (await serverModel.findOne({ _id: server }, { projection: { name: 1 } }))
        ?.name;
    return await fail(deployment._id, `${name ?? "A server"}: ${error}`);
  }

  const updated = await deploymentModel.findOneAndUpdate(
    { _id: deployment._id, status: "deploying" },
    { $addToSet: { "rollout.servers.$[s].healthy": status.workload } },
    {
      arrayFilters: [{ "s.server": server, "s.state": "applying" }],
      returnDocument: "after",
    },
  );
  const entry = updated?.rollout?.servers.find((s) => s.server.equals(server));
  if (!updated || !entry) return;

  const release = await releaseModel.findOne({ _id: updated.release }, {
    projection: { services: 1 },
  });
  const slug =
    (await projectModel.findOne({ _id: project }, { projection: { slug: 1 } }))
      ?.slug;
  const expected = release!.services.map((s) =>
    workloadName(slug!, release!.services.length, s)
  );
  if (!expected.every((w) => entry.healthy.includes(w))) return;

  const marked = await deploymentModel.updateOne(
    { _id: deployment._id, status: "deploying" },
    { $set: { "rollout.servers.$[s].state": "healthy" } },
    { arrayFilters: [{ "s.server": server, "s.state": "applying" }] },
  );
  if (marked.modifiedCount) await advance(deployment._id);
}

async function advance(id: ObjectId) {
  const deployment = await deploymentModel.findOne({
    _id: id,
    status: "deploying",
  });
  const rollout = deployment?.rollout;
  if (!deployment || !rollout) return;
  const allHealthy = rollout.servers.every((s) => s.state === "healthy");

  if (rollout.phase === "rolling") {
    const next = rollout.servers.find((s) => s.state === "pending");
    if (next) {
      const claimed = await deploymentModel.updateOne(
        { _id: id, status: "deploying" },
        { $set: { "rollout.servers.$[s].state": "applying" } },
        { arrayFilters: [{ "s.server": next.server, "s.state": "pending" }] },
      );
      if (claimed.modifiedCount) await applyTo(id, [next.server]);
      return;
    }
    if (allHealthy) await complete(id);
    return;
  }

  if (!allHealthy) return;
  if (rollout.phase === "prepare") {
    // Every server runs the new set: switch traffic everywhere in one round.
    const switched = await deploymentModel.updateOne(
      { _id: id, status: "deploying", "rollout.phase": "prepare" },
      {
        $set: {
          "rollout.phase": "switch",
          "rollout.servers": rollout.servers.map((s) => ({
            ...s,
            state: "applying",
            healthy: [],
          })),
        },
      },
    );
    if (switched.modifiedCount) {
      await applyTo(
        id,
        rollout.servers.map((s) => s.server),
      );
    }
    return;
  }
  await complete(id);
}

async function complete(id: ObjectId) {
  const finished = now();
  const deployment = await deploymentModel.findOneAndUpdate(
    { _id: id, status: "deploying" },
    {
      $set: { status: "healthy", finishedAt: finished },
      $unset: { active: "", deadlineAt: "" },
    },
    { returnDocument: "after" },
  );
  if (!deployment) return;
  await deploymentModel.updateOne({ _id: id }, {
    $set: {
      durationMs: finished.getTime() -
        (deployment.startedAt ?? deployment.createdAt).getTime(),
    },
  });

  const before = await projectModel.findOneAndUpdate(
    { _id: deployment.project },
    {
      $set: {
        activeRelease: deployment.release!,
        placedOn: deployment.servers,
        status: "running",
        updatedAt: finished,
      },
    },
    { returnDocument: "before", projection: { placedOn: 1, tenant: 1 } },
  );
  // Prune first, so the refreshed specs stop keeping pruned images.
  if (before) {
    await pruneReleases(deployment.project, before.tenant, deployment.release!);
    await pruneHistory(deployment.project);
  }
  // Servers the project left drop it; the others drop the finished rollout's extra state.
  await refreshSpecs([...deployment.servers, ...(before?.placedOn ?? [])]);
  log.info(`Deployment ${id} is healthy`);
  await onDeploySucceeded(deployment.project);
  await startNext(deployment.project);
}

/** Deployments kept per project, newest first; older ones go (PLAN §20). */
const HISTORY_KEPT = 100;

async function pruneHistory(project: ObjectId) {
  const [oldest] = await deploymentModel.find({ project }, {
    sort: { createdAt: -1 },
    skip: HISTORY_KEPT - 1,
    limit: 1,
    projection: { createdAt: 1 },
  }).toArray();
  if (!oldest) return;
  await deploymentModel.deleteMany({
    project,
    createdAt: { $lt: oldest.createdAt },
    status: { $in: ["healthy", "failed", "cancelled"] },
  });
}

/** Keeps the newest N releases (plan `releasesKept`) plus the active one. */
async function pruneReleases(
  project: ObjectId,
  tenant: ObjectId,
  active: ObjectId,
) {
  const { limits } = await entitlements.resolve(tenant);
  const kept = await releaseModel.find({ project }, {
    sort: { number: -1 },
    limit: limits.releasesKept,
    projection: { _id: 1 },
  }).toArray();
  const gone = { project, _id: { $nin: [active, ...kept.map((r) => r._id)] } };
  const dropped = await releaseModel.find(gone, {
    projection: { pushedImage: 1, builtinRegistry: 1 },
    limit: 1_000,
  }).toArray();
  await releaseModel.deleteMany(gone);
  await dropBuiltinImages(tenant, dropped);
}

/**
 * Fails (or cancels) a deployment and reverts: servers already switched get
 * the active release back through their spec (auto-revert, PLAN §10). Only
 * a failure alerts.
 */
export async function fail(
  id: ObjectId,
  error: string,
  status: "failed" | "cancelled" = "failed",
) {
  const deployment = await deploymentModel.findOneAndUpdate(
    { _id: id, status: { $in: ["queued", ...ACTIVE] } },
    {
      $set: {
        status,
        finishedAt: now(),
        errorSummary: error.slice(0, 4_000),
      },
      $unset: { active: "", deadlineAt: "" },
    },
    { returnDocument: "before" },
  );
  if (!deployment) return;
  if (status === "failed") {
    log.warn(`Deployment ${id} failed: ${error}`);
    await onDeployFailed(deployment, error);
  }
  // Builds still running would hold their servers' build lock for nothing.
  for (const build of deployment.builds ?? []) {
    if (build.status !== "running") continue;
    await issueCommand({
      server: build.server,
      tenant: deployment.tenant,
      type: "build.cancel",
      payload: { deployment: String(id) },
    }).catch((e) => log.warn(`build.cancel on ${build.server}: ${e}`));
  }

  if (deployment.rollout) await refreshSpecs(deployment.servers);
  const project = await projectModel.findOne({ _id: deployment.project }, {
    projection: { activeRelease: 1 },
  });
  // A release that never ran is useless for rollbacks; a rollback's release stays.
  if (
    deployment.release && deployment.trigger !== "rollback" &&
    !project?.activeRelease?.equals(deployment.release)
  ) {
    const dropped = await releaseModel.findOneAndDelete(
      { _id: deployment.release },
      { projection: { pushedImage: 1, builtinRegistry: 1 } },
    );
    if (dropped) await dropBuiltinImages(deployment.tenant, [dropped]);
  }
  if (project) {
    await projectModel.updateOne({ _id: deployment.project }, {
      $set: { status: project.activeRelease ? "running" : "failed" },
    });
    await startNext(deployment.project);
  }
}

/**
 * Builds and rollouts past their deadline fail (a server went offline, a
 * build hung): one project's on reads, every project's from the sweep.
 */
export async function expireStale(project?: ObjectId) {
  const stale = await deploymentModel.find(
    {
      ...(project ? { project } : {}),
      status: { $in: [...ACTIVE] },
      deadlineAt: { $lt: now() },
    },
    { projection: { status: 1 }, limit: 20 },
  ).toArray();
  for (const d of stale) {
    await fail(
      d._id,
      d.status === "building"
        ? "The build didn't finish in time (is the build server online?)"
        : "Servers didn't report healthy in time (are they online?)",
    );
  }
}

export async function cancel(tenant: ObjectId, id: ObjectId) {
  const deployment = await deploymentModel.findOne({ _id: id, tenant });
  if (!deployment) throw Response.notFound("Deployment not found");
  if (deployment.status === "queued") {
    await deploymentModel.updateOne({ _id: id, status: "queued" }, {
      $set: {
        status: "cancelled",
        finishedAt: now(),
        errorSummary: "Cancelled",
      },
    });
    return;
  }
  if (!ACTIVE.includes(deployment.status as typeof ACTIVE[number])) {
    throw Response.badRequest("This deployment has finished");
  }
  await fail(id, "Cancelled", "cancelled");
}

/** Rollback = a deployment of a kept release, without rebuilding (PLAN §10). */
export async function rollback(opts: {
  tenant: ObjectId;
  project: ObjectId;
  release: ObjectId;
  user: ObjectId;
}) {
  const [project, release] = await Promise.all([
    projectModel.findOne({ _id: opts.project, tenant: opts.tenant }),
    releaseModel.findOne({ _id: opts.release, project: opts.project }),
  ]);
  if (!project || !release) throw Response.notFound("Release not found");
  const missing = missingBuilds(release, project.servers);
  if (missing) throw Response.badRequest(missing);
  return await deploy({
    tenant: opts.tenant,
    project: opts.project,
    user: opts.user,
    trigger: "rollback",
    release: release._id,
  });
}

/** A per-server build only exists on the servers that built it. */
function missingBuilds(
  release: Pick<TRelease, "number" | "image" | "pushedImage" | "builtOn">,
  servers: ObjectId[],
) {
  if (!release.image || release.pushedImage) return undefined;
  return servers.some((s) => !release.builtOn.some((b) => b.equals(s)))
    ? `Release ${release.number} was built on other servers; deploy again to build it for the current ones`
    : undefined;
}

/**
 * Restart (PLAN §10): the live build rolls out again with the variables and
 * settings as they are now, as a new release, without building. With the
 * rolling strategy the app stays up.
 */
export async function restart(opts: {
  tenant: ObjectId;
  project: ObjectId;
  user: ObjectId;
}) {
  const project = await projectModel.findOne(
    { _id: opts.project, tenant: opts.tenant },
    { projection: { activeRelease: 1, servers: 1 } },
  );
  if (!project) throw Response.notFound("Project not found");
  const live = project.activeRelease &&
    await releaseModel.findOne({ _id: project.activeRelease }, {
      projection: { number: 1, image: 1, pushedImage: 1, builtOn: 1 },
    });
  if (!live) throw Response.badRequest("Deploy it first: nothing is live yet");
  const missing = missingBuilds(live, project.servers);
  if (missing) throw Response.badRequest(missing);
  return await deploy({ ...opts, trigger: "restart" });
}

/**
 * "Clear build cache" (PLAN §9.2): a new cache id, the next build skips the
 * layer cache, and the servers that built it drop its cache mounts.
 */
export async function clearBuildCache(
  tenant: ObjectId,
  project: ObjectId,
  user?: ObjectId,
) {
  const doc = await projectModel.findOneAndUpdate(
    { _id: project, tenant },
    { $inc: { cacheEpoch: 1 }, $set: { noCacheNext: true } },
    { projection: { servers: 1, placedOn: 1 } },
  );
  if (!doc) throw Response.notFound("Project not found");
  const built = await deploymentModel.distinct("builds.server", {
    project,
    "builds.server": { $exists: true },
  });
  const servers = new Map(
    [...doc.servers, ...doc.placedOn, ...built].map((s) => [String(s), s]),
  );
  for (const server of servers.values()) {
    await issueCommand({
      server,
      tenant,
      type: "cache.clear",
      payload: { project: project.toHexString() },
      createdBy: user,
    }).catch((e) => log.warn(`cache.clear on ${server}: ${e}`));
  }
}

/**
 * "Clear all build caches" for a workspace (PLAN §9.2): every server drops
 * its whole build cache, dangling images and the BuildKit volumes other
 * tools left behind, to free disk; the next builds start cold. Machines
 * too: they build nothing of ours, but other tools on them do (Dokploy's
 * caches filled the pool machine, 2026-11-20). Returns how many servers
 * were asked.
 */
export async function clearAllBuildCaches(tenant: ObjectId, user?: ObjectId) {
  const servers = await serverModel.find({ tenant, status: "active" }, {
    projection: { _id: 1 },
    limit: 1_000,
  }).toArray();
  let asked = 0;
  for (const { _id } of servers) {
    await issueCommand({
      server: _id,
      tenant,
      type: "cache.clear",
      payload: { all: true },
      createdBy: user,
    }).then(() => asked++, (e) => log.warn(`cache.clear on ${_id}: ${e}`));
  }
  return asked;
}

/** GitHub `push` webhook: deploy every auto-deploy project on that branch (PLAN §16 6c). */
export async function deployOnPush(
  integration: ObjectId,
  tenant: ObjectId,
  push: TPushEvent,
) {
  const branch = push.ref?.startsWith("refs/heads/")
    ? push.ref.slice("refs/heads/".length)
    : undefined;
  if (!branch || push.deleted || !push.after || !push.repository?.full_name) {
    return 0;
  }

  const projects = await projectModel.find({
    tenant,
    "source.type": "github",
    "source.gitIntegration": integration,
    "source.repo": push.repository.full_name,
    "source.branch": branch,
    autoDeploy: true,
    // Stopped projects skip pushes quietly: not a failed deploy.
    stopped: { $ne: true },
  }, {
    projection: { _id: 1, servers: 1, deployStrategy: 1, watchPaths: 1 },
    limit: 50,
  }).toArray();

  const commit: TCommit = {
    sha: push.after,
    ...(push.head_commit?.message
      ? { message: push.head_commit.message.split("\n")[0].slice(0, 300) }
      : {}),
    ...(push.head_commit?.author?.name
      ? { author: push.head_commit.author.name }
      : {}),
  };
  // A monorepo's projects deploy only when their own paths changed; when
  // GitHub's file list may be incomplete, every project deploys.
  const files = changedFiles(push);
  let started = 0;
  for (const project of projects) {
    if (
      project.watchPaths?.length && files &&
      !touches(files, project.watchPaths)
    ) {
      log.info(
        `Push ${
          push.after.slice(0, 7)
        } skips ${project._id}: none of its watched paths changed`,
      );
      continue;
    }
    try {
      // Paused while the platform is in attack mode (PLAN §31.1), and recorded.
      if ((await attackMode()).on) {
        throw new Error("Attack mode is on: push deploys are paused");
      }
      await deploy({ tenant, project: project._id, trigger: "push", commit });
      started++;
    } catch (error) {
      await refusedPush(tenant, project, commit, error);
    }
  }
  return started;
}

/**
 * A push deploy that was refused (the plan's deploys per hour, a server over
 * the server limit…) shows on the project as a failed deployment with why,
 * and fires "Deploy failed", instead of only reaching the log.
 */
async function refusedPush(
  tenant: ObjectId,
  project: Pick<TProjectDoc, "_id" | "servers" | "deployStrategy">,
  commit: TCommit,
  error: unknown,
) {
  const why =
    (error instanceof Response
      ? await errorText(error).catch(() => `HTTP ${error.status}`)
      : message(error)).slice(0, 480);
  log.warn(`Push deploy of ${project._id} refused: ${why}`);
  const at = now();
  const deployment: TDeployment = {
    tenant,
    project: project._id,
    trigger: "push",
    strategy: project.deployStrategy,
    status: "failed",
    servers: project.servers,
    builds: [],
    commit,
    noCache: false,
    createdAt: at,
    finishedAt: at,
    errorSummary: why,
  };
  try {
    await deploymentModel.insertOne(deployment);
    await onDeployFailed(deployment, why);
  } catch (e) {
    log.warn(`Recording the refused push deploy of ${project._id}: ${e}`);
  }
}
