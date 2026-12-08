import z from "zod";
import { Router } from "@/core/http/router.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { saveVersion } from "@/lib/build/templates.ts";
import { $templateContent } from "@/schemas/build/template.ts";

/**
 * Built-in templates, edited by platform admins (PLAN §9.1). Root only: no
 * member policy grants this router. A save adds a version every workspace
 * sees; projects stay on theirs until they update.
 */
export default new Router("/api", function templatesAdmin(router) {
  const $params = z.object({ id: $objectId });

  router.post("/:id/versions", function saveSystemVersion() {
    const $return = z.object({ version: z.number() });

    return {
      shape: () => ({
        params: $params,
        body: $templateContent,
        return: $return,
      }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const content = $templateContent.parse(await bodyAsJson(req));
        const { user } = await withAuthSession(req);
        const version = await saveVersion({
          id,
          tenant: "system",
          user: user._id,
          content,
        });
        return Response.json({ version });
      },
    };
  });
}).group("Admin");
