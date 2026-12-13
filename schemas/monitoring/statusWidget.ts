import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/** What a public status widget can show (PLAN §39.5); its maker picks. */
export const $widgetShows = z.enum([
  "status",
  "uptime",
  "bars",
  "responseTime",
  "cpu",
  "memory",
  "storage",
  "incidents",
  "lastDeploy",
]);
export type TWidgetShows = z.output<typeof $widgetShows>;

const $color = z.string().regex(
  /^(#[0-9a-fA-F]{3,8}|transparent)$/,
  "A hex color (#1f2937) or transparent",
);

/**
 * How a widget looks, to blend into the site that embeds it (PLAN §39.5).
 * Every value is a hex color, a plain font list or a number, so nothing
 * can be injected into its page. The embed link's query can override each
 * (`?bg=transparent&fg=%23111827&font=Inter`).
 */
export const $widgetStyle = z.object({
  bg: $color.optional().describe(
    "Background; transparent shows the site's own (then pick the light or dark theme that matches it)",
  ),
  fg: $color.optional().describe("Text"),
  muted: $color.optional().describe("Secondary text"),
  border: $color.optional().describe("Lines and empty bars"),
  ok: $color.optional().describe("Up (the bars and the status dot)"),
  warn: $color.optional().describe("Some downtime that day"),
  bad: $color.optional().describe("Down"),
  font: z.string().regex(/^[A-Za-z0-9 ,-]{1,80}$/).optional().describe(
    "Font family list, e.g. Inter, system-ui (fonts the visitor has; nothing is downloaded)",
  ),
  radius: z.coerce.number().int().min(0).max(24).optional().describe(
    "Corner radius of the bars, in px",
  ),
  padding: z.coerce.number().int().min(0).max(32).optional().describe(
    "Space around the content, in px",
  ),
});
export type TWidgetStyle = z.output<typeof $widgetStyle>;

/**
 * A project's public status widget (PLAN §39.5): an `<iframe>` anyone with
 * its token can load. Read-only, and only what `shows` lists; removing it
 * revokes the token.
 */
export const $statusWidget = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  project: $objectId.meta({ ref: "projects" }),
  token: z.string(),
  title: z.string().max(80).optional(),
  shows: z.array($widgetShows).min(1).max(9),
  theme: z.enum(["auto", "light", "dark"]),
  style: $widgetStyle.optional(),
  createdBy: $objectId.meta({ ref: "users" }),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type TStatusWidget = z.output<typeof $statusWidget>;
export const statusWidgetModel = mongodb.db().collection<TStatusWidget>(
  "statusWidgets",
);

/** Making one (the route and the assistant's tool). */
export const $statusWidgetInput = z.object({
  project: $objectId,
  title: z.string().trim().max(80).optional().describe(
    "Shown at the top; the project's name when empty",
  ),
  shows: z.array($widgetShows).min(1).max(9).default([
    "status",
    "uptime",
    "bars",
  ]).describe(
    "status, uptime (24 h to 90 days), bars (the last 90 days), responseTime, cpu, memory, storage, incidents, lastDeploy",
  ),
  theme: z.enum(["auto", "light", "dark"]).default("auto"),
  style: $widgetStyle.optional().describe(
    "Colors, font and spacing to match the site it's embedded in",
  ),
});
