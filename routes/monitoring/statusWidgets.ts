import z from "zod";
import { ObjectId } from "mongodb";
import { encodeBase64Url } from "@std/encoding/base64url";
import { Response } from "@/core/http/response.ts";
import { Router } from "@/core/http/router.ts";
import { bodyAsJson, paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { Env } from "@/core/utils/env.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { assertFeature } from "@/lib/billing/features.ts";
import { accessIn, P_DEPLOY, projectFlags, VIEW } from "@/lib/access/access.ts";
import { embedSnippet, widgetHeight } from "@/lib/monitoring/widget.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import {
  $statusWidgetInput,
  $widgetShows,
  $widgetStyle,
  statusWidgetModel,
  type TStatusWidget,
} from "@/schemas/monitoring/statusWidget.ts";

/**
 * Public status widgets (PLAN §39.5): made per project by someone who may
 * deploy it, choosing what it shows; an `<iframe>` to paste anywhere.
 * Removing one revokes its link. The plan's Alerts.
 */

const MAX_PER_PROJECT = 10;

const urlOf = (token: string, kind: "embed" | "json" = "embed") =>
  `${Env.getSync("BASE_URL").replace(/\/+$/, "")}/status/${kind}/${token}`;

const view = (
  w: TStatusWidget & { _id: ObjectId },
  projectName: string,
) => {
  const url = urlOf(w.token);
  return {
    _id: w._id,
    project: w.project,
    projectName,
    title: w.title,
    shows: w.shows,
    theme: w.theme,
    style: w.style,
    url,
    json: urlOf(w.token, "json"),
    embed: embedSnippet(url, w.title || projectName, widgetHeight(w.shows)),
    createdAt: w.createdAt,
  };
};

export default new Router("/api", function statusWidgets(router) {
  const $params = z.object({ id: $objectId });
  const $view = z.object({
    _id: z.string(),
    project: z.string(),
    projectName: z.string(),
    title: z.string().optional(),
    shows: z.array($widgetShows),
    theme: z.enum(["auto", "light", "dark"]),
    style: $widgetStyle.optional(),
    url: z.string().describe("The widget's page"),
    json: z.string().describe(
      "The same data as JSON, for a site that draws its own UI (CORS open, 60 s cache)",
    ),
    embed: z.string().describe("The <iframe> to paste into a site"),
    createdAt: z.string(),
  });
  const $input = $statusWidgetInput;
  const $patch = $input.omit({ project: true }).partial();

  /** The project, if the caller may make its widgets. */
  const mayChange = async (req: Request, tenant: ObjectId, id: ObjectId) => {
    if (!(projectFlags(await accessIn(req), id) & P_DEPLOY)) {
      throw Response.forbidden("Only someone who may deploy it");
    }
    const project = await projectModel.findOne({ _id: id, tenant }, {
      projection: { name: 1 },
    });
    if (!project) throw Response.notFound("Unknown project");
    return project;
  };

  router.get("/", function list() {
    const $query = z.object({ project: $objectId.optional() });
    return {
      shape: () => ({ query: $query, return: z.array($view) }),
      handler: async (req) => {
        const { project } = $query.parse(queryAsJson(req));
        const { tenant } = await withTenant(req);
        const access = await accessIn(req);
        const widgets = await statusWidgetModel.find({
          tenant: tenant._id,
          ...(project ? { project } : {}),
        }, { sort: { createdAt: -1 }, limit: 200 }).toArray();
        const mine = widgets.filter((w) =>
          projectFlags(access, w.project) & VIEW
        );
        const names = await projectModel.find({
          _id: { $in: mine.map((w) => w.project) },
        }, { projection: { name: 1 } }).toArray();
        return Response.json(mine.map((w) =>
          view(
            w,
            names.find((p) => p._id.equals(w.project))?.name ?? "Project",
          )
        ));
      },
    };
  });

  router.post("/", function create() {
    return {
      shape: () => ({ body: $input, return: $view }),
      handler: async (req) => {
        const body = $input.parse(await bodyAsJson(req));
        const { tenant, user } = await withTenant(req);
        await assertFeature(tenant._id, "alerts");
        const project = await mayChange(req, tenant._id, body.project);
        if (
          await statusWidgetModel.countDocuments({ project: body.project }) >=
            MAX_PER_PROJECT
        ) {
          throw Response.badRequest(
            `A project has at most ${MAX_PER_PROJECT} widgets`,
          );
        }
        const now = new Date();
        const widget = {
          _id: new ObjectId(),
          tenant: tenant._id,
          project: body.project,
          token: encodeBase64Url(crypto.getRandomValues(new Uint8Array(24))),
          ...(body.title ? { title: body.title } : {}),
          shows: [...new Set(body.shows)],
          theme: body.theme,
          ...(body.style ? { style: body.style } : {}),
          createdBy: user._id,
          createdAt: now,
          updatedAt: now,
        };
        await statusWidgetModel.insertOne(widget);
        return Response.json(view(widget, project.name));
      },
    };
  });

  router.patch("/:id", function update() {
    return {
      shape: () => ({ params: $params, body: $patch, return: $view }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const body = $patch.parse(await bodyAsJson(req));
        const { tenant } = await withTenant(req);
        await assertFeature(tenant._id, "alerts");
        const widget = await statusWidgetModel.findOne({
          _id: id,
          tenant: tenant._id,
        });
        if (!widget) throw Response.notFound("Unknown widget");
        const project = await mayChange(req, tenant._id, widget.project);
        const next = await statusWidgetModel.findOneAndUpdate({ _id: id }, {
          $set: {
            ...(body.shows ? { shows: [...new Set(body.shows)] } : {}),
            ...(body.theme ? { theme: body.theme } : {}),
            ...(body.style ? { style: body.style } : {}),
            ...(body.title ? { title: body.title } : {}),
            updatedAt: new Date(),
          },
          ...(body.title === "" ? { $unset: { title: "" } } : {}),
        }, { returnDocument: "after" });
        return Response.json(view(next!, project.name));
      },
    };
  });

  router.del("/:id", function del() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        const widget = await statusWidgetModel.findOne({
          _id: id,
          tenant: tenant._id,
        });
        if (!widget) throw Response.notFound("Unknown widget");
        await mayChange(req, tenant._id, widget.project);
        await statusWidgetModel.deleteOne({ _id: id });
        return Response.json({ ok: true });
      },
    };
  });
}).group("Monitoring");
