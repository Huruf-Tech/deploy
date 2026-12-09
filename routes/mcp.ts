import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { OAuth2 } from "@/plugins/Huruf-Tech/thunder-core/lib/oauth2.ts";
import { isCookieSession } from "@/lib/security/stepUp.ts";
import { handleMcp } from "@/lib/mcp/server.ts";
import { TIER_SCOPE } from "@/lib/mcp/tools.ts";

/**
 * The MCP server (PLAN §34): `POST /mcp`, stateless Streamable HTTP. Signed in
 * with an OAuth token issued for this resource or an API key with `mcp.*`
 * scopes; never the dashboard's cookie, which another site could ride on.
 */
// Every tier's scope, `mcp.shell` too: clients ask for what this advertises
// (`scopes_supported`), so a scope missing here never reaches the consent screen.
OAuth2.addProtectedResource({
  path: "/mcp",
  name: "Huruf Deploy",
  scopes: Object.values(TIER_SCOPE),
});

const notStreaming = () =>
  Response.json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "This server answers POST requests only (no SSE streams).",
    },
    id: null,
  }, { status: 405, headers: { Allow: "POST" } });

export default new Router("/", function mcp(router) {
  router.post("/", function call() {
    return {
      shape: () => ({
        body: z.unknown().describe("A JSON-RPC message or batch (MCP)"),
        return: z.unknown(),
      }),
      handler: async (req) => {
        const session = await withAuthSession(req, true);
        // The guard answers a missing or bad token with the 401 that starts sign-in.
        if (!session) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        if (isCookieSession(session)) {
          return Response.json({
            error: "invalid_request",
            error_description:
              "Connect with an API key or an app (OAuth), not the dashboard's sign-in.",
          }, { status: 403 });
        }
        return await handleMcp(req, session);
      },
    };
  });

  // Stateless: no server-to-client stream to open, no session to end.
  router.get("/", function stream() {
    return { handler: notStreaming };
  });
  router.del("/", function end() {
    return { handler: notStreaming };
  });
}).group("AI");
