import z from "zod";
import { Router } from "@/core/http/router.ts";
import { paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { cache } from "@/core/utils/cache.ts";
import { hasFeature } from "@/lib/billing/features.ts";
import { projectUptime } from "@/lib/monitoring/projectUptime.ts";
import { renderWidget } from "@/lib/monitoring/widget.ts";
import {
  $widgetStyle,
  statusWidgetModel,
} from "@/schemas/monitoring/statusWidget.ts";

/**
 * A status widget's public page (PLAN §39.5): `/status/embed/<token>`, for an
 * `<iframe>` on any site. No sign-in; the token is the only key, and the page
 * shows only what the widget's maker picked. Cached 60 s here and by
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

export default new Router("/", function status(router) {
  const $params = z.object({ token: z.string().regex(/^[\w-]{20,64}$/) });

  router.get("/embed/:token", function embed() {
    return {
      handler: async (req) => {
        const parsed = $params.safeParse(paramsAsJson(req));
        if (!parsed.success) return gone();
        const widget = await widgetOf(parsed.data.token);
        // Without the plan's Alerts there's nothing to show.
        if (!widget || !await hasFeature(widget.tenant, "alerts")) {
          return gone();
        }
        const data = await projectUptime(
          String(widget.tenant),
          String(widget.project),
        );
        if (!data) return gone();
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
});
