import { Env } from "@/core/utils/env.ts";
import type { TAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { tagAuditVia } from "@/lib/audit/audit.ts";
import type { TAuditVia } from "@/schemas/security/audit.ts";

/**
 * MCP tools call our own routes in process, with the caller's own credentials
 * (PLAN §34.2): RBAC narrowed to the token's scopes, access per server and
 * project, working hours, attack mode, plan limits and the audit log all
 * apply as they do to the dashboard. There is no second permission model.
 */

export type TMcpCaller = {
  /** The `/mcp` request: its credentials and origin are passed on. */
  req: Request;
  session: TAuthSession;
  via: TAuditVia;
};

/** A refusal or failure from the route a tool called, in its own words. */
export class McpToolError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Headers an inner request keeps: the credential, and where the call came from. */
const PASSED_ON = [
  "authorization",
  "x-api-key",
  "x-forwarded-for",
  "x-real-ip",
  "user-agent",
];

type THandler = (req: Request) => Promise<Response>;
let handler: THandler | undefined;
// Loaded on first use: the app's handler imports every route, this one included.
const appHandler = async () =>
  handler ??= (await import("@/serve.base.ts")).default as THandler;

/** Calls `METHOD path` as the caller, in `workspace`; throws `McpToolError` on a refusal. */
export async function callApi<T = unknown>(
  caller: TMcpCaller,
  tool: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opts: {
    workspace?: string;
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL(path, Env.getSync("BASE_URL"));
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }
  const headers = new Headers({ "content-type": "application/json" });
  for (const name of PASSED_ON) {
    const value = caller.req.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (opts.workspace) headers.set("x-tenant-id", opts.workspace);
  const body = opts.body !== undefined
    ? new TextEncoder().encode(JSON.stringify(opts.body))
    : undefined;
  // With its length declared, the router's body limit keeps this very Request
  // (it copies one without), so the audit tag below stays on it.
  if (body) headers.set("content-length", String(body.byteLength));

  const inner = new Request(url, {
    method,
    headers,
    ...(body ? { body } : {}),
  });
  // The audit log records this call as the assistant's, with its tool (§35.8).
  tagAuditVia(inner, { ...caller.via, tool });

  const res = await (await appHandler())(inner);
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // A plain-text body (Response.badRequest("…")) is the message itself.
  }
  if (!res.ok) {
    const message =
      (json as { message?: string; error_description?: string } | undefined)
        ?.message ??
        (json as { error_description?: string } | undefined)
          ?.error_description ??
        (text.slice(0, 300) || `Refused (${res.status})`);
    throw new McpToolError(message, res.status);
  }
  return json as T;
}
