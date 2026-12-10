import { ObjectId } from "mongodb";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Response } from "@/core/http/response.ts";
import type { TAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { rateLimiter } from "@/lib/services.ts";
import { auditLater, auditWho, recordAudit } from "@/lib/audit/audit.ts";
import { callApi, McpToolError, type TMcpCaller } from "@/lib/mcp/call.ts";
import {
  TIER_SCOPE,
  type TTier,
  type TTool,
  type TToolContext,
  workspacesOf,
} from "@/lib/mcp/tools.ts";
import { MCP_TOOLS } from "@/lib/mcp/catalog.ts";
import { onMcpUse } from "@/lib/mcp/connected.ts";
import { featureRefusal, hasFeature } from "@/lib/billing/features.ts";
import type { TAuditVia } from "@/schemas/security/audit.ts";

/**
 * The MCP server (PLAN §34.2): stateless, one per request, answering in one
 * JSON response. Nothing is kept between calls; the caller's credentials ride
 * on every request.
 */

/** Tool calls a user may make a minute, across all their apps (§34.5). */
const CALLS_PER_MINUTE = 120;
/** The most a tool returns to the model (§34.5). */
const MAX_OUTPUT = 64 * 1024;

const INSTRUCTIONS = [
  "Huruf Deploy runs people's apps on their own servers. These tools look at, debug and change a workspace on behalf of the signed-in user, never beyond what that user may do.",
  "Start with overview (or list_workspaces when the user has several workspaces).",
  "For 'why is X down', use diagnose_project if it's offered, else get_project, list_deployments and get_logs.",
  "Deploys and other long tasks return at once: follow them with get_deployment.",
  "Ask the user before anything that stops, rolls back or deletes.",
  "Shell tools, when offered, need the server unlocked: ask the user for their 2FA code only when a command needs it, and say what you'll run and why.",
].join(" ");

/**
 * Which tiers the credential's scopes allow; an unscoped or `*` key allows all
 * but the shell, which is only ever granted by name (§34.10).
 */
export function tiersOf(session: TAuthSession): Set<TTier> {
  const scopes = session.scopes ?? [];
  const all = scopes.includes("*") || scopes.includes("full_access");
  return new Set(
    (Object.keys(TIER_SCOPE) as TTier[]).filter((tier) =>
      scopes.includes(TIER_SCOPE[tier]) || (all && tier !== "shell")
    ),
  );
}

/** The app or key behind the call, for the audit log (§35.8). */
export function viaOf(session: TAuthSession): TAuditVia {
  const named = session as TAuthSession & {
    apiKey?: { _id?: ObjectId };
    oauthClient?: { _id?: ObjectId };
  };
  const id = named.oauthClient?._id ?? named.apiKey?._id;
  return { kind: "mcp", ...(id ? { id: new ObjectId(String(id)) } : {}) };
}

const asText = (value: unknown) => {
  const text = JSON.stringify(value ?? null, null, 1);
  return text.length > MAX_OUTPUT
    ? text.slice(0, MAX_OUTPUT) +
      `\n… cut at ${
        MAX_OUTPUT / 1024
      } KB: ask for less (a project, a shorter time).`
    : text;
};

function register(server: McpServer, tool: TTool, caller: TMcpCaller) {
  server.registerTool(tool.name, {
    title: tool.title,
    description: tool.description,
    inputSchema: tool.input,
    annotations: {
      title: tool.title,
      readOnlyHint: !!tool.readOnly,
      destructiveHint: !!tool.destructive,
      openWorldHint: false,
    },
  }, async (args: Record<string, unknown>) => {
    const user = caller.session.user._id;
    if (!await rateLimiter.hit(`mcp:${user}`, CALLS_PER_MINUTE, 60)) {
      return {
        isError: true,
        content: [{
          type: "text" as const,
          text:
            `Too many tool calls: at most ${CALLS_PER_MINUTE} a minute. Wait a minute and try again.`,
        }],
      };
    }

    let workspace: string | undefined;
    let allowed: string | undefined; // the workspace, once its plan allows MCP
    let called = false;
    let target: { kind: string; id: ObjectId } | undefined;
    const ctx: TToolContext = {
      caller,
      tool: tool.name,
      target: (kind, id) => {
        if (ObjectId.isValid(id)) target = { kind, id: new ObjectId(id) };
      },
      workspace: async () => {
        if (allowed) return allowed;
        const asked = args.workspace;
        const mine = typeof asked === "string"
          ? []
          : await workspacesOf(caller, tool.name);
        if (typeof asked !== "string" && mine.length !== 1) {
          throw new McpToolError(
            `Say which workspace (workspace: <id>). This user has ${mine.length}: ${
              mine.map((w) => `${w.name} (${w.id})`).join(", ")
            }.`,
            400,
          );
        }
        workspace = typeof asked === "string" ? asked : mine[0].id;
        // AI access is a plan feature (PLAN §22); a bad id is refused by the API.
        if (
          ObjectId.isValid(workspace) &&
          !await hasFeature(new ObjectId(workspace), "mcp")
        ) throw new McpToolError(featureRefusal("mcp"), 403);
        return (allowed = workspace);
      },
      api: async (method, path, opts) => {
        const ws = tool.noWorkspace ? undefined : await ctx.workspace();
        called = true;
        return await callApi(caller, tool.name, method, path, {
          ...opts,
          workspace: ws,
        });
      },
    };

    let status = 200;
    try {
      const result = await tool.run(ctx, args);
      return { content: [{ type: "text" as const, text: asText(result) }] };
    } catch (error) {
      status = error instanceof McpToolError ? error.status : 500;
      const message = error instanceof McpToolError
        ? error.message
        : "Something went wrong on our side; try again.";
      return {
        isError: true,
        content: [{ type: "text" as const, text: message }],
      };
    } finally {
      // A change is recorded by the audit hook on its inner request; a read,
      // or anything refused before reaching a route, is recorded here once
      // (folded hourly, §35.8).
      if (tool.readOnly || !called) {
        const tenant = workspace && ObjectId.isValid(workspace)
          ? new ObjectId(workspace)
          : undefined;
        auditLater(() =>
          recordAudit({
            ...auditWho(caller.req, caller.session),
            ...(tenant ? { tenant } : {}),
            via: { ...caller.via, tool: tool.name },
            action: `mcp.${tool.name}`,
            ...(target ? { target, refs: [target.id] } : {}),
            status,
          }, { fold: !!tool.readOnly })
        );
      }
    }
  });
}

/** Answers one MCP request (JSON-RPC over Streamable HTTP, stateless). */
export async function handleMcp(req: Request, session: TAuthSession) {
  const tiers = tiersOf(session);
  if (!tiers.size) {
    return Response.json({
      error: "insufficient_scope",
      error_description:
        "This key or app has none of the mcp.read, mcp.operate or mcp.manage scopes.",
    }, {
      status: 403,
      headers: {
        "WWW-Authenticate":
          'Bearer error="insufficient_scope", scope="mcp.read mcp.operate mcp.manage"',
      },
    });
  }

  const caller: TMcpCaller = { req, session, via: viaOf(session) };
  // The first time this app works for this user, they hear of it (§35.8).
  onMcpUse(req, session, caller.via);
  const server = new McpServer(
    { name: "huruf-deploy", title: "Huruf Deploy", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  for (const tool of MCP_TOOLS) {
    if (tiers.has(tool.tier)) register(server, tool, caller);
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    // Read it whole before closing: the transport's stream ends with it.
    const body = await res.text();
    return new Response(body || null, {
      status: res.status,
      headers: res.headers,
    });
  } finally {
    await server.close().catch(() => {});
  }
}
