import z from "zod";
import { Router } from "@/core/http/router.ts";
import { paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { cache } from "@/core/utils/cache.ts";
import { hasFeature } from "@/lib/billing/features.ts";
import { projectUptime } from "@/lib/monitoring/projectUptime.ts";
import { renderWidget, widgetJson } from "@/lib/monitoring/widget.ts";
import {
  $widgetStyle,
  statusWidgetModel,
} from "@/schemas/monitoring/statusWidget.ts";

/**
 * A status widget's public page (PLAN §39.5): `/status/embed/<token>`, for an
 * `<iframe>` on any site, and the same data as JSON at `/status/json/<token>`
 * for a site with its own UI. No sign-in; the token is the only key, and both
 * show only what the widget's maker picked. Cached 60 s here and by
 * browsers, so a busy site costs one lookup a minute.
 */

const widgetOf = cache(
  (token: string) => statusWidgetModel.findOne({ token }),
  60_000,
);

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "public, max-age=60",
  // No scripts, nothing loaded; any site may frame it.
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *",
  "x-robots-tag": "noindex",
};

const gone = () =>
  new Response(
    `<!DOCTYPE html><meta charset="utf-8"><title>Not found</title><p style="font:13px system-ui;color:#71717a">This status widget doesn't exist.</p>`,
    { status: 404, headers: HEADERS },
  );

// Any site's own code may read it: thunder-core's CORS hook allows every origin.
const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "public, max-age=60",
  "x-robots-tag": "noindex",
};

const $params = z.object({ token: z.string().regex(/^[\w-]{20,64}$/) });

/** The widget and its project's data, or undefined when there's none to show. */
async function lookup(req: Request) {
  const parsed = $params.safeParse(paramsAsJson(req));
  if (!parsed.success) return;
  const widget = await widgetOf(parsed.data.token);
  // Without the plan's Alerts there's nothing to show.
  if (!widget || !await hasFeature(widget.tenant, "alerts")) return;
  const data = await projectUptime(
    String(widget.tenant),
    String(widget.project),
  );
  return data && { widget, data };
}

export default new Router("/", function status(router) {
  router.get("/embed/:token", function embed() {
    return {
      handler: async (req) => {
        const found = await lookup(req);
        if (!found) return gone();
        const { widget, data } = found;
        // The embedding site may restyle it in the link; a bad value is ignored.
        const query = queryAsJson(req) as Record<string, unknown>;
        const theme = ["auto", "light", "dark"].includes(String(query.theme))
          ? query.theme as "auto" | "light" | "dark"
          : widget.theme;
        const style = { ...widget.style };
        for (const [key, field] of Object.entries($widgetStyle.shape)) {
          const value = field.safeParse(query[key]);
          if (query[key] !== undefined && value.success) {
            Object.assign(style, { [key]: value.data });
          }
        }
        return new Response(
          renderWidget({ ...widget, theme, style }, data),
          { headers: HEADERS },
        );
      },
    };
  });

  router.get("/json/:token", function json() {
    return {
      handler: async (req) => {
        const found = await lookup(req);
        if (!found) {
          return new Response(
            JSON.stringify({ error: "This status widget doesn't exist." }),
            { status: 404, headers: JSON_HEADERS },
          );
        }
        return new Response(
          JSON.stringify(widgetJson(found.widget, found.data)),
          { headers: JSON_HEADERS },
        );
      },
    };
  });
});
