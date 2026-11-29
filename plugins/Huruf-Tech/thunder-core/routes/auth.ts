import z from "zod";
import { Router } from "@/core/http/router.ts";
import { paramsAsJson, serveAssets } from "@/core/http/utils.ts";
import { Env } from "@/core/utils/env.ts";
import { auth as betterAuth } from "@/lib/auth.ts";

import { fromFileUrl } from "@std/path/from-file-url";

export default new Router(function auth({ all, get }) {
  get("/branding", function branding() {
    const $return = z.object({
      name: z.string().min(1).max(255),
      description: z.string().max(1000).optional(),
      logo: z.string().optional(),
      heroImage: z.string().optional(),
      heroTitle: z.string().max(255).optional(),
      homepageURL: z.string().optional(),
      dashboardURL: z.string().optional(),
      termsURL: z.string().optional(),
      privacyURL: z.string().optional(),
      theme: z.record(z.string(), z.string()),
      hidePoweredBy: z.boolean().optional(),
    });

    return {
      shape: () => ({
        return: $return,
      }),
      handler: async (_req: Request) => {
        return Response.json(
          {
            name: await Env.get("APP_DISPLAY_NAME", true) ?? "Thunder",
            description: await Env.get("APP_DESCRIPTION", true),
            logo: await Env.get("APP_LOGO", true),
            heroImage: await Env.get("APP_HERO_IMAGE", true),
            heroTitle: await Env.get("APP_HERO_TITLE", true),
            homepageURL: await Env.get("APP_HOMEPAGE_URL", true),
            dashboardURL: await Env.get("APP_DASHBOARD_URL", true),
            termsURL: await Env.get("APP_TERMS_URL", true),
            privacyURL: await Env.get("APP_PRIVACY_URL", true),
            theme: await Env.params("APP_THEME", true),
            hidePoweredBy: await Env.enabled("APP_HIDE_POWERED_BY", true),
          } satisfies z.output<typeof $return>,
        );
      },
    };
  });

  get("/api/capabilities", function capabilities() {
    return {
      shape: () => ({
        return: z.object({
          capabilities: z.array(z.string()),
        }),
      }),
      handler: async () => {
        return Response.json({
          capabilities: await Env.list("BETTER_AUTH_CAPABILITIES"),
        });
      },
    };
  });

  all("/api{/*endpoint}", function handleAuth() {
    const $params = z.object({
      endpoint: z.array(z.string()).optional(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        // Impersonation (`POST /admin/impersonate-user`) is break-glass: it
        // mints a session as any user. better-auth gates it only by the admin
        // `impersonate` permission, which a privilege-escalation bug can
        // reach, so it is additionally disabled here unless the `impersonate`
        // capability is explicitly enabled — off by default. The HTTP boundary
        // blocks every caller regardless of role. `/admin/stop-impersonating`
        // is never blocked, so an active impersonation can always be exited.
        if (new URL(req.url).pathname.endsWith("/admin/impersonate-user")) {
          const caps = await Env.list("BETTER_AUTH_CAPABILITIES");

          if (!caps.includes("impersonate")) {
            return Response.json(
              {
                message: "Impersonation is disabled",
                code: "IMPERSONATION_DISABLED",
              },
              { status: 403 },
            );
          }
        }

        const res = await betterAuth.handler(req);

        // The `bearer()` plugin advertises `set-auth-token` through
        // Access-Control-Expose-Headers, which hands browser JS the raw
        // session token - an XSS there would exfiltrate a long-lived session.
        // The plugin is enabled only so `lib/authBridge.ts` can talk to
        // better-auth server-side, so the header never needs to leave here.
        if (!res.headers.has("set-auth-token")) return res;

        const headers = new Headers(res.headers);

        headers.delete("set-auth-token");

        const exposed = (headers.get("access-control-expose-headers") ?? "")
          .split(",")
          .map((header) => header.trim())
          .filter((header) =>
            header && header.toLowerCase() !== "set-auth-token"
          );

        if (exposed.length) {
          headers.set("access-control-expose-headers", exposed.join(", "));
        } else {
          headers.delete("access-control-expose-headers");
        }

        return new Response(res.body, {
          status: res.status,
          statusText: res.statusText,
          headers,
        });
      },
    };
  });

  get("{/*endpoint}", function betterAuthUI() {
    const $params = z.object({
      endpoint: z.array(z.string()).optional(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: (req) => {
        const { endpoint } = $params.parse(paramsAsJson(req));

        return serveAssets(
          req,
          fromFileUrl(import.meta.resolve("../public/auth/www")),
          endpoint?.join("/"),
        );
      },
    };
  });
}).group("Auth");
