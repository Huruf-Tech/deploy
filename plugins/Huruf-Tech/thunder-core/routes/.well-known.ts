import { Router } from "@/core/http/router.ts";
import { paramsAsJson } from "@/core/http/utils.ts";
import z from "zod";
// Mapped, not relative: a relative specifier resolves against the importing
// file's own URL, and the route loader imports route files by a path built
// from `Deno.cwd()` - which on Windows can differ in the case of the drive
// letter. That gives the handlers a second copy of the module, with its own
// empty protected-resource registry.
import { OAuth2 } from "@/lib/oauth2.ts";

export default new Router(function wellKnown({ get }) {
  get("/oauth-authorization-server{/*endpoint}", function oauthServerMeta() {
    const $params = z.object({
      endpoint: z.array(z.string()).optional(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async () => {
        return Response.json(await OAuth2.createOAuthConfig());
      },
    };
  });

  /**
   * RFC 9728 protected resource metadata, which is how an MCP client gets
   * from "I was refused" to "here is who can sign me in".
   *
   * It lives here rather than in the host app because routes match on their
   * file name: nothing outside this file can answer under `/.well-known`.
   * What it describes comes from the app, through
   * `OAuth2.addProtectedResource`.
   */
  get("/oauth-protected-resource{/*endpoint}", function protectedResource() {
    const $params = z.object({
      endpoint: z.array(z.string()).optional(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const { endpoint } = $params.parse(paramsAsJson(req));

        // No suffix answers with the first resource registered, because
        // clients try the suffixed path first and fall back to this one.
        const resource = OAuth2.resourceForSuffix(endpoint?.join("/"));

        if (!resource) {
          return Response.json({
            error: "not_found",
            error_description: "No protected resource is registered here.",
          }, { status: 404 });
        }

        return Response.json(await OAuth2.resourceMetadata(resource));
      },
    };
  });

  get("/openid-configuration{/*endpoint}", function openidConfig() {
    const $params = z.object({
      endpoint: z.array(z.string()).optional(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async () => {
        return Response.json(await OAuth2.createOAuthConfig());
      },
    };
  });
}).group("Default");
