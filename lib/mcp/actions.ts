import z from "zod";
import { OAuth2 } from "@/plugins/Huruf-Tech/thunder-core/lib/oauth2.ts";
import {
  $projectInput,
  $projectUpdate,
} from "@/schemas/applications/project.ts";
import { McpToolError } from "@/lib/mcp/call.ts";
import { $alertRuleInput, $alertRulePatch } from "@/lib/monitoring/rules.ts";
import { METRICS_BY_TARGET } from "@/schemas/monitoring/alert.ts";
import { $statusWidgetInput } from "@/schemas/monitoring/statusWidget.ts";
import {
  $workspace,
  routeShape,
  type TTool,
  type TToolContext,
} from "@/lib/mcp/tools.ts";

/**
 * Tools that change things (PLAN §34.4): `mcp.operate` deploys, cancels,
 * rolls back, restarts, stops and starts; `mcp.manage` creates, changes and
 * deletes projects, variables and domains. Each calls the same route the
 * dashboard does, as the user.
 */

const $id = (what: string) =>
  z.string().regex(/^[a-f0-9]{24}$/, `A ${what} id (24 hex characters)`);

// --- Deleting needs the person's yes, enforced here (§34.4) -----------------

const CONFIRM_SECONDS = 5 * 60;
const CONFIRM_SECRET = "mcp-confirm";

const $confirm = z.string().max(2_000).optional().describe(
  "Leave out at first: the tool answers with what would be deleted and a confirmation token. Show that to the user, and only after they say yes, call again with the token.",
);

/**
 * A delete answers first with a preview and a token good for 5 minutes, bound
 * to the user, the tool and the exact target; only a second call with that
 * token deletes. So an assistant can't delete without showing the person what
 * goes, whatever its client does with hints.
 */
async function confirmed(
  ctx: TToolContext,
  target: string,
  token: unknown,
  preview: () => Promise<Record<string, unknown>>,
): Promise<true | Record<string, unknown>> {
  const subject = String(ctx.caller.session.user._id);
  const what = `${ctx.tool}:${await ctx.workspace()}:${target}`;
  if (typeof token === "string" && token) {
    const ok = await OAuth2.verifyJWT<{ what?: string }>(token, {
      secret: CONFIRM_SECRET,
    }).then(
      ({ payload }) => payload.sub === subject && payload.what === what,
      () => false,
    );
    if (!ok) {
      throw new McpToolError(
        "That confirmation token is wrong or expired: call again without it for a new one, and ask the user again.",
        400,
      );
    }
    return true;
  }
  return {
    confirmationRequired: true,
    ...await preview(),
    confirm: await OAuth2.signJWT({ what }, {
      subject,
      secret: CONFIRM_SECRET,
      ttl: CONFIRM_SECONDS,
    }),
    note:
      "Nothing was deleted. Show the user what goes, and if they agree, call again with `confirm` set to this token (valid 5 minutes).",
  };
}

type TVariable = {
  _id: string;
  key: string;
  value?: string;
  isSecret: boolean;
  kind?: string;
  stage?: string;
};

const $variableScope = z.enum(["project", "tenant"]).default("project")
  .describe(
    "project: one project's; tenant: shared by every project in the workspace",
  );

const scoped = (args: Record<string, unknown>) => {
  const scope = args.scope === "tenant" ? "tenant" : "project";
  if (scope === "project" && !args.project) {
    throw new McpToolError("project is required for a project variable", 400);
  }
  return {
    scope,
    ...(scope === "project" ? { project: String(args.project) } : {}),
  } as { scope: "project" | "tenant"; project?: string };
};

const findVariable = async (
  ctx: TToolContext,
  where: { scope: string; project?: string },
  key: string,
) =>
  (await ctx.api<TVariable[]>("GET", "/variables/api", { query: where }))
    .find((v) => v.key === key);

export const OPERATE_TOOLS: TTool[] = [
  {
    name: "deploy_project",
    title: "Deploy a project",
    description:
      "Builds and deploys a project: its branch's latest commit, or another branch or commit given as `ref`. Returns the deployment id at once; follow it with get_deployment.",
    tier: "operate",
    input: {
      workspace: $workspace,
      project: $id("project"),
      ref: z.string().max(255).optional().describe(
        "Branch or commit; the project's branch by default",
      ),
      noCache: z.boolean().optional().describe(
        "Build without the cache (slower; for a build that broke strangely)",
      ),
    },
    run: (ctx, args) =>
      ctx.api("POST", `/projects/api/${args.project}/deploy`, {
        body: {
          ...(args.ref ? { ref: args.ref } : {}),
          noCache: !!args.noCache,
        },
      }),
  },
  {
    name: "cancel_deployment",
    title: "Cancel a deployment",
    description:
      "Stops a queued, building or deploying deployment. What runs now keeps running.",
    tier: "operate",
    input: { workspace: $workspace, deployment: $id("deployment") },
    run: (ctx, args) =>
      ctx.api("POST", `/projects/api/deployments/${args.deployment}/cancel`),
  },
  {
    name: "rollback_project",
    title: "Roll back a project",
    description:
      "Deploys a kept release again (from list_releases), as it was built. Ask the user first.",
    tier: "operate",
    destructive: true,
    input: {
      workspace: $workspace,
      project: $id("project"),
      release: $id("release"),
    },
    run: (ctx, args) =>
      ctx.api("POST", `/projects/api/${args.project}/rollback`, {
        body: { release: args.release },
      }),
  },
  {
    name: "restart_project",
    title: "Restart a project",
    description:
      "Restarts a project's containers one by one from the same release, without a build.",
    tier: "operate",
    input: { workspace: $workspace, project: $id("project") },
    run: (ctx, args) =>
      ctx.api("POST", `/projects/api/${args.project}/restart`),
  },
  {
    name: "stop_project",
    title: "Stop a project",
    description:
      "Stops a project without deleting it: no containers run, its domains answer 404, pushes don't deploy it. Images and volumes stay. Ask the user first.",
    tier: "operate",
    destructive: true,
    input: { workspace: $workspace, project: $id("project") },
    run: (ctx, args) =>
      ctx.api("PUT", `/projects/api/${args.project}/stopped`, {
        body: { stopped: true },
      }),
  },
  {
    name: "start_project",
    title: "Start a project",
    description: "Starts a stopped project again from its current release.",
    tier: "operate",
    input: { workspace: $workspace, project: $id("project") },
    run: (ctx, args) =>
      ctx.api("PUT", `/projects/api/${args.project}/stopped`, {
        body: { stopped: false },
      }),
  },
  {
    name: "clear_build_cache",
    title: "Clear a project's build cache",
    description:
      "Clears the project's build cache on its servers; the next deploy builds from scratch.",
    tier: "operate",
    input: { workspace: $workspace, project: $id("project") },
    run: (ctx, args) =>
      ctx.api("POST", `/projects/api/${args.project}/clearCache`),
  },
];

export const MANAGE_TOOLS: TTool[] = [
  {
    name: "list_variables",
    title: "List variables",
    description:
      "A project's variables, or the workspace's shared ones (`scope: tenant`). Secret values are never shown.",
    tier: "read",
    readOnly: true,
    input: {
      workspace: $workspace,
      scope: $variableScope,
      project: $id("project").optional(),
    },
    run: async (ctx, args) =>
      (await ctx.api<TVariable[]>("GET", "/variables/api", {
        query: scoped(args),
      })).map((v) => ({
        id: v._id,
        key: v.key,
        value: v.isSecret ? "(secret)" : v.value,
        secret: v.isSecret,
        stage: v.stage,
        kind: v.kind,
      })),
  },
  {
    name: "create_project",
    title: "Create a project",
    description:
      "Creates a project from a template, a GitHub repository, a Git URL, a Dockerfile, an image or a compose file, on chosen servers (see placement). Set `deployNow` to deploy at once. Answers with `internal`: the private addresses other projects use to reach it.",
    tier: "manage",
    input: { workspace: $workspace, ...routeShape($projectInput) },
    run: async (ctx, { workspace: _, ...body }) => {
      const created = await ctx.api<{ _id: string }>("POST", "/projects/api", {
        body,
      });
      // Where other projects reach it, so the next one can be wired to it.
      const { internal } = await ctx.api<{ internal: unknown }>(
        "GET",
        `/projects/api/${created._id}`,
      );
      return { ...created, internal };
    },
  },
  {
    name: "update_project",
    title: "Change a project",
    description:
      "Changes a project's settings (name, runtime, servers, replicas, autoscale, public port, deploy strategy, auto deploy, template version and inputs…); only the fields given change. Says whether a redeploy is needed.",
    tier: "manage",
    input: {
      workspace: $workspace,
      project: $id("project"),
      ...routeShape($projectUpdate.partial()),
    },
    run: (ctx, { workspace: _, project, ...body }) =>
      ctx.api("PATCH", `/projects/api/${project}`, { body }),
  },
  {
    name: "delete_project",
    title: "Delete a project",
    description:
      "Deletes a project: its containers, releases, variables and domains, and the data in its volumes. Needs the user's confirmation: see `confirm`.",
    tier: "manage",
    destructive: true,
    input: {
      workspace: $workspace,
      project: $id("project"),
      confirm: $confirm,
    },
    run: async (ctx, args) => {
      const id = String(args.project);
      const ok = await confirmed(ctx, id, args.confirm, async () => {
        const p = await ctx.api<
          {
            name: string;
            servers?: unknown[];
            volumes?: { name?: string; mountPath?: string }[];
          }
        >("GET", `/projects/api/${id}`);
        const domains = await ctx.api<{ hostname: string }[]>(
          "GET",
          "/domains/api",
          { query: { project: id } },
        ).catch(() => []);
        return {
          wouldDelete: {
            project: p.name,
            servers: p.servers?.length ?? 0,
            volumes: (p.volumes ?? []).map((v) => v.mountPath ?? v.name),
            domains: domains.map((d) => d.hostname),
          },
        };
      });
      if (ok !== true) return ok;
      await ctx.api("DELETE", `/projects/api/${id}`);
      return { deleted: true };
    },
  },
  {
    name: "set_variable",
    title: "Set a variable",
    description:
      "Creates a variable, or changes its value if the key exists, for a project or the whole workspace (`scope: tenant`). Running containers get it on the next deploy.",
    tier: "manage",
    input: {
      workspace: $workspace,
      scope: $variableScope,
      project: $id("project").optional(),
      key: z.string().min(1).max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      value: z.string().max(65_536),
      secret: z.boolean().optional().describe(
        "Secret values are never shown again (new variables only)",
      ),
      stage: z.enum(["build", "runtime", "both"]).optional().describe(
        "When it's available: runtime (default), build, or both",
      ),
    },
    run: async (ctx, args) => {
      const where = scoped(args);
      const key = String(args.key);
      const existing = await findVariable(ctx, where, key);
      if (existing) {
        await ctx.api("PATCH", `/variables/api/${existing._id}`, {
          body: {
            ...where,
            value: args.value,
            ...(args.stage ? { stage: args.stage } : {}),
          },
        });
        return { key, updated: true, redeployNeeded: true };
      }
      await ctx.api("POST", "/variables/api", {
        body: {
          ...where,
          key,
          value: args.value,
          isSecret: !!args.secret,
          kind: "env",
          stage: args.stage ?? "runtime",
        },
      });
      return { key, created: true, redeployNeeded: true };
    },
  },
  {
    name: "delete_variable",
    title: "Delete a variable",
    description:
      "Deletes a variable from a project or the workspace. Needs the user's confirmation: see `confirm`.",
    tier: "manage",
    destructive: true,
    input: {
      workspace: $workspace,
      scope: $variableScope,
      project: $id("project").optional(),
      key: z.string().min(1).max(128),
      confirm: $confirm,
    },
    run: async (ctx, args) => {
      const where = scoped(args);
      const key = String(args.key);
      const existing = await findVariable(ctx, where, key);
      if (!existing) throw new McpToolError(`No variable ${key}`, 404);
      const ok = await confirmed(
        ctx,
        existing._id,
        args.confirm,
        () =>
          Promise.resolve({
            wouldDelete: {
              variable: key,
              scope: where.scope,
              secret: existing.isSecret,
            },
          }),
      );
      if (ok !== true) return ok;
      await ctx.api("DELETE", `/variables/api/${existing._id}`, {
        query: where,
      });
      return { deleted: key };
    },
  },
  {
    name: "add_domain",
    title: "Add a domain",
    description:
      "Adds a custom domain to a project. The answer says which DNS records to create; then call check_domain.",
    tier: "manage",
    input: {
      workspace: $workspace,
      project: $id("project"),
      hostname: z.string().min(1).max(253),
    },
    run: (ctx, args) =>
      ctx.api("POST", "/domains/api", {
        body: { project: args.project, hostname: args.hostname },
      }),
  },
  {
    name: "check_domain",
    title: "Check a domain",
    description:
      "Checks a domain's DNS and certificate again, and says what's still missing.",
    tier: "manage",
    input: { workspace: $workspace, domain: $id("domain") },
    run: (ctx, args) => ctx.api("POST", `/domains/api/${args.domain}/check`),
  },
  {
    name: "remove_domain",
    title: "Remove a domain",
    description:
      "Removes a custom domain from its project; the site stops answering on it. Needs the user's confirmation: see `confirm`.",
    tier: "manage",
    destructive: true,
    input: {
      workspace: $workspace,
      domain: $id("domain"),
      confirm: $confirm,
    },
    run: async (ctx, args) => {
      const id = String(args.domain);
      const ok = await confirmed(ctx, id, args.confirm, async () => {
        const d = await ctx.api<{ hostname: string }>(
          "GET",
          `/domains/api/${id}`,
        );
        return { wouldDelete: { domain: d.hostname } };
      });
      if (ok !== true) return ok;
      await ctx.api("DELETE", `/domains/api/${id}`);
      return { deleted: true };
    },
  },
  {
    name: "create_alert_rule",
    title: "Create an alert rule",
    description: `Creates an alert rule. A server rule watches ${
      METRICS_BY_TARGET.server.join(", ")
    }; a project rule ${
      METRICS_BY_TARGET.project.join(", ")
    }. Leave target.ref out to watch every server (or project), new ones included. cpu, memory and disk are percents (above fires), room is free MiB (below fires); threshold and forSec have defaults. Email channels go to workspace members only. Needs the plan's Alerts feature.`,
    tier: "manage",
    input: { workspace: $workspace, ...routeShape($alertRuleInput) },
    run: (ctx, { workspace: _, ...body }) =>
      ctx.api("POST", "/alertRules/api", { body }),
  },
  {
    name: "update_alert_rule",
    title: "Change an alert rule",
    description:
      "Changes an alert rule (see list_alert_rules); only the fields given change. `enabled: false` mutes it. Send channels to replace them all; a webhook's masked URL sent back unchanged keeps it.",
    tier: "manage",
    input: {
      workspace: $workspace,
      rule: $id("alert rule"),
      ...routeShape($alertRulePatch),
    },
    run: async (ctx, { workspace: _, rule, ...body }) => {
      await ctx.api("PATCH", `/alertRules/api/${rule}`, { body });
      return { updated: true };
    },
  },
  {
    name: "delete_alert_rule",
    title: "Delete an alert rule",
    description:
      "Deletes an alert rule; its open alerts close without a notice. Needs the user's confirmation: see `confirm`.",
    tier: "manage",
    destructive: true,
    input: {
      workspace: $workspace,
      rule: $id("alert rule"),
      confirm: $confirm,
    },
    run: async (ctx, args) => {
      const id = String(args.rule);
      const ok = await confirmed(ctx, id, args.confirm, async () => {
        const rule = (await ctx.api<
          { _id: string; name: string; metric: string }[]
        >("GET", "/alertRules/api")).find((r) => r._id === id);
        if (!rule) throw new McpToolError("No such alert rule", 404);
        return { wouldDelete: { rule: rule.name, metric: rule.metric } };
      });
      if (ok !== true) return ok;
      await ctx.api("DELETE", `/alertRules/api/${id}`);
      return { deleted: true };
    },
  },
  {
    name: "create_status_widget",
    title: "Create a status widget",
    description:
      "Makes a public status widget for a project, to show its uptime on a site (a status page, a footer, a dashboard). Pick what it shows, and set `style` (colors, font, radius, padding; `bg: transparent` with the matching light or dark theme) from the app's own design so it blends in. The answer has `embed`, an <iframe> to paste into the app's HTML, and `url`; the link also takes style overrides as query parameters (`?bg=transparent&fg=%23111827&font=Inter`). For an app that draws its own status UI, fetch `json` instead (style is ignored there): GET, no sign-in, any origin, cached 60 s; a key is present only for what the widget shows (status 'up'|'down'|'stopped'; uptime {day,week,month,quarter} in percent, null before the project existed; days [{day,uptime}] for 90 days; responseMs; cpu/memory {used,total,last24h:[{hour,value}]} in vCPU/bytes; storage {used,total}; lastDeploy {status,at}; incidents [{cause,label,from,to,durationMs}]), plus name and updatedAt. Anyone with either link sees what it shows, nothing more. Needs deploy rights on the project and the plan's Alerts.",
    tier: "manage",
    input: { workspace: $workspace, ...routeShape($statusWidgetInput) },
    run: (ctx, { workspace: _, ...body }) =>
      ctx.api("POST", "/statusWidgets/api", { body }),
  },
  {
    name: "delete_status_widget",
    title: "Delete a status widget",
    description:
      "Removes a status widget: its link stops working (within a minute) on every site that embeds it. Needs the user's confirmation: see `confirm`.",
    tier: "manage",
    destructive: true,
    input: {
      workspace: $workspace,
      widget: $id("widget"),
      confirm: $confirm,
    },
    run: async (ctx, args) => {
      const id = String(args.widget);
      const ok = await confirmed(ctx, id, args.confirm, async () => {
        const widget = (await ctx.api<
          { _id: string; projectName: string; url: string }[]
        >("GET", "/statusWidgets/api")).find((w) => w._id === id);
        if (!widget) throw new McpToolError("No such widget", 404);
        return {
          wouldDelete: { widget: widget.url, project: widget.projectName },
        };
      });
      if (ok !== true) return ok;
      await ctx.api("DELETE", `/statusWidgets/api/${id}`);
      return { deleted: true };
    },
  },
];
