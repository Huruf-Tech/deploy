import z from "zod";
import { ObjectId } from "mongodb";
import { tenantCreator } from "@/lib/core/tenants.ts";
import { resolveVariableSet } from "@/lib/variables/variables.ts";
import { McpToolError } from "@/lib/mcp/call.ts";
import {
  $workspace,
  cantStart,
  type TTool,
  type TToolContext,
  UNTRUSTED,
} from "@/lib/mcp/tools.ts";

/**
 * Debugging tools (PLAN §34.4, Phase 23b): logs and build logs through the
 * same streams the dashboard opens, read once with a bounded wait; the
 * reachability check; and `diagnose_project`, which gathers them in one call.
 * Secret values are masked before any text leaves (§34.5).
 */

const $id = (what: string) =>
  z.string().regex(/^[a-f0-9]{24}$/, `A ${what} id (24 hex characters)`);

/** A call waits at most this long for an agent (§34.5). */
const WAIT_MS = 10_000;
const MAX_LINES = 500;
// Terminal color codes, stripped as the dashboard does.
// deno-lint-ignore no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

type TContainer = {
  server: string;
  serverName: string;
  name: string;
  service: string;
};
type TProject = {
  _id: string;
  name: string;
  status?: string;
  containers?: TContainer[];
};
type TDeployment = {
  _id: string;
  status: string;
  builtOn?: string[];
  /** Each server's part; a build that failed early (at the clone) is only here. */
  servers?: { _id: string; build?: string }[];
  error?: string;
};

/**
 * Opens a stream as the caller, reads what arrives within the wait, closes it.
 * Logs come from the agent through its polls (§3.6), so a slow or offline
 * server returns what it sent in time, or nothing.
 */
async function readStream(
  ctx: TToolContext,
  path: string,
  body: Record<string, unknown>,
) {
  const { session } = await ctx.api<{ session: string }>("POST", path, {
    body,
  });
  const until = Date.now() + WAIT_MS;
  let after = 0;
  let text = "";
  let finished = false;
  try {
    while (Date.now() < until && !finished) {
      const { chunks, closed } = await ctx.api<{
        chunks: { seq: number; data: string; done?: boolean; error?: string }[];
        closed?: boolean;
      }>("GET", `/streams/api/${session}/chunks`, {
        query: { after, wait: "true" },
      });
      for (const c of chunks) {
        after = Math.max(after, c.seq);
        text += c.data;
        if (c.error) text += `\n[error] ${c.error}\n`;
        if (c.done) finished = true;
      }
      if (closed) break;
      // Logs keep coming; a tail is enough once something has arrived.
      if (path.endsWith("/logs") && text && !chunks.length) break;
    }
  } finally {
    await ctx.api("POST", `/streams/api/${session}/close`).catch(() => {});
  }
  return { text: text.replace(ANSI, ""), complete: finished };
}

/** The project's and workspace's secret values (resolved on our side, never returned). */
export async function secretsOf(workspace: string, project: string) {
  const tenant = new ObjectId(workspace);
  const set = await resolveVariableSet({
    user: await tenantCreator(tenant),
    tenant,
    project: new ObjectId(project),
  }).catch(() => []);
  return set
    .filter((v) => v.isSecret && v.value.length >= 6)
    .map((v) => ({ key: v.key, value: v.value }))
    // Longest first, so a secret containing another is masked whole.
    .sort((a, b) => b.value.length - a.value.length);
}

/** Apps print their configuration: secret values become `[secret KEY]` (§34.5). */
export const maskSecrets = (
  text: string,
  secrets: { key: string; value: string }[],
) =>
  secrets.reduce(
    (out, s) => out.split(s.value).join(`[secret ${s.key}]`),
    text,
  );

const tail = (text: string, lines: number) => {
  const all = text.split("\n");
  return all.length > lines ? all.slice(-lines).join("\n") : text;
};

async function containerLogs(
  ctx: TToolContext,
  project: TProject,
  opts: { lines: number; since?: string; server?: string; service?: string },
) {
  const containers = (project.containers ?? []).filter((c) =>
    (!opts.server || c.server === opts.server) &&
    (!opts.service || c.service === opts.service)
  ).slice(0, 4);
  if (!containers.length) {
    throw new McpToolError(
      project.status === "stopped"
        ? "The project is stopped: it has no containers"
        : "No running containers match: deploy it first, or check server and service",
      404,
    );
  }
  const secrets = await secretsOf(await ctx.workspace(), project._id);
  return await Promise.all(containers.map(async (c) => {
    const { text } = await readStream(ctx, "/streams/api/logs", {
      server: c.server,
      container: c.name,
      tail: opts.lines,
      ...(opts.since ? { since: opts.since } : {}),
    }).catch((e) => ({ text: `[could not read: ${(e as Error).message}]` }));
    return {
      server: c.serverName,
      service: c.service,
      container: c.name,
      logs: maskSecrets(tail(text, opts.lines), secrets),
    };
  }));
}

async function buildLog(
  ctx: TToolContext,
  project: string,
  deployment: TDeployment,
  lines: number,
) {
  // A deployments list leaves out each server's part: read the deployment.
  const full = deployment.servers ? deployment : await ctx.api<TDeployment>(
    "GET",
    `/projects/api/deployments/${deployment._id}`,
  );
  // `builtOn` is filled once a build succeeds; one that failed (even at the
  // clone) still names its server, with its log there.
  const server = full.builtOn?.[0] ??
    (full.servers?.find((s) => s.build === "failed") ??
      full.servers?.find((s) => s.build))?._id;
  if (!server) {
    return {
      log: "",
      note:
        "No server built this deployment (an image source, or it never started).",
    };
  }
  const { text, complete } = await readStream(ctx, "/streams/api/build", {
    server,
    deployment: deployment._id,
  });
  const secrets = await secretsOf(await ctx.workspace(), project);
  return {
    log: maskSecrets(tail(text, lines), secrets),
    ...(complete ? {} : { note: "Partial: the server sent no more in time." }),
  };
}

const getProject = (ctx: TToolContext, project: string) =>
  ctx.api<TProject>("GET", `/projects/api/${project}`);

export const DEBUG_TOOLS: TTool[] = [
  {
    name: "get_logs",
    title: "Container logs",
    description:
      `A project's container logs: the last lines (default 200, at most ${MAX_LINES}) or those since a time, from each server it runs on. Secret values are masked. ${UNTRUSTED}`,
    tier: "read",
    readOnly: true,
    input: {
      workspace: $workspace,
      project: $id("project"),
      lines: z.number().int().min(1).max(MAX_LINES).optional(),
      since: z.string().regex(/^\d+[smh]$/).optional().describe(
        "e.g. 10m, 2h",
      ),
      server: $id("server").optional().describe("Only this server's"),
      service: z.string().max(64).optional().describe(
        "Only this compose service's",
      ),
    },
    run: async (ctx, args) => {
      ctx.target?.("project", String(args.project));
      const project = await getProject(ctx, String(args.project));
      return await containerLogs(ctx, project, {
        lines: Number(args.lines ?? 200),
        ...(args.since ? { since: String(args.since) } : {}),
        ...(args.server ? { server: String(args.server) } : {}),
        ...(args.service ? { service: String(args.service) } : {}),
      });
    },
  },
  {
    name: "get_build_log",
    title: "Build log",
    description:
      `The build log of a deployment, from the server that built it (the last lines, default 300). Secret values are masked. ${UNTRUSTED}`,
    tier: "read",
    readOnly: true,
    input: {
      workspace: $workspace,
      deployment: $id("deployment"),
      lines: z.number().int().min(1).max(MAX_LINES).optional(),
    },
    run: async (ctx, args) => {
      const deployment = await ctx.api<TDeployment & { project: string }>(
        "GET",
        `/projects/api/deployments/${args.deployment}`,
      );
      ctx.target?.("project", String(deployment.project));
      return await buildLog(
        ctx,
        String(deployment.project),
        deployment,
        Number(args.lines ?? 300),
      );
    },
  },
  {
    name: "check_reach",
    title: "Check reachability",
    description:
      "Whether a project is reachable, hop by hop: its domains and public port, the ingress, each server's edge proxy, and the app. Each failing hop says why.",
    tier: "read",
    readOnly: true,
    input: { workspace: $workspace, project: $id("project") },
    run: (ctx, args) => {
      ctx.target?.("project", String(args.project));
      return ctx.api("GET", `/projects/api/${args.project}/reach`);
    },
  },
  {
    name: "diagnose_project",
    title: "Diagnose a project",
    description:
      `Everything needed to answer "why is this broken?" in one call: the project's status, its last deployments, the build log tail of the last failed one, recent container logs, reachability and open alerts. Secret values are masked. ${UNTRUSTED}`,
    tier: "read",
    readOnly: true,
    input: { workspace: $workspace, project: $id("project") },
    run: async (ctx, args) => {
      const id = String(args.project);
      ctx.target?.("project", id);
      const [project, deployments, reach, alerts] = await Promise.all([
        getProject(ctx, id),
        ctx.api<(TDeployment & { createdAt?: string; trigger?: string })[]>(
          "GET",
          `/projects/api/${id}/deployments`,
        ),
        ctx.api("GET", `/projects/api/${id}/reach`).catch((e) => ({
          error: (e as Error).message,
        })),
        ctx.api<{ projectName?: string }[]>("GET", "/alertEvents/api", {
          query: { open: "true", limit: 100 },
        }),
      ]);
      const recent = deployments.slice(0, 5);
      const failed = recent.find((d) => d.status === "failed");
      const [build, logs] = await Promise.all([
        failed
          ? buildLog(ctx, id, failed, 80).catch((e) => ({
            log: "",
            note: (e as Error).message,
          }))
          : undefined,
        project.containers?.length
          ? containerLogs(ctx, project, { lines: 60 }).catch((e) => ({
            error: (e as Error).message,
          }))
          : undefined,
      ]);
      const { containers: _, ...rest } = project;
      // First: a server that can't start containers explains every failed
      // deploy and restart there (PLAN §36.3).
      const servers = (project as { servers?: { _id?: string }[] }).servers ??
        [];
      const docs = await Promise.all(
        servers.filter((s) => s._id).map((s) =>
          ctx.api<{ results?: Record<string, unknown>[] }>(
            "GET",
            `/servers/api/${s._id}`,
          ).then((r) => r.results?.[0]).catch(() => undefined)
        ),
      );
      const broken = docs.filter((s): s is Record<string, unknown> =>
        !!s && !!cantStart(s)
      );
      return {
        ...(broken.length
          ? {
            cantStartContainers: broken.map((s) => ({
              server: s.name,
              error: cantStart(s),
              fix:
                "A partition is restarted by its machine on its own; otherwise restart the server from its page, then deploy again.",
            })),
          }
          : {}),
        project: rest,
        containers: project.containers?.map((c) => ({
          server: c.serverName,
          service: c.service,
          name: c.name,
        })),
        recentDeployments: recent.map((d) => ({
          id: d._id,
          status: d.status,
          trigger: d.trigger,
          at: d.createdAt,
          ...(d.error ? { error: d.error } : {}),
        })),
        ...(failed
          ? { lastFailedBuild: { deployment: failed._id, ...build } }
          : {}),
        ...(logs ? { recentLogs: logs } : {}),
        reach,
        openAlerts: alerts.filter((a) => a.projectName === project.name),
      };
    },
  },
];
