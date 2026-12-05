import { Router } from "@/core/http/router.ts";
import { createCRUD } from "@/core/utils/createCRUD.ts";
import {
  oauthClientInputSchema,
  oauthClientModel,
  oauthClientSchema,
} from "@/schemas/oauthClient.ts";
import { ObjectId } from "mongodb";
import { withAuthSession } from "../utils/withAuthSession.ts";
import { oauthConsentModel } from "@/schemas/oauthConsent.ts";

export default new Router("/api", function oauthClients(router) {
  createCRUD({
    router,
    schema: oauthClientSchema,
    insertSchema: oauthClientInputSchema,
    model: oauthClientModel,
  }, {
    projection: {
      secret: 0,
    },
    isolationFields: async (req) => {
      const { user } = await withAuthSession(req);

      return {
        // Self-registered clients have no `createdBy`, so this is also what
        // keeps them out of the list rather than swamping it.
        createdBy: new ObjectId(user._id),
      };
    },
    hooks: {
      // Taking a client away has to take its grants with it, or its tokens
      // keep resolving through consents that point at nothing.
      afterDel: async ({ _id, results, session }) => {
        if (!results.deletedCount) {
          throw new Error("No record deleted!", { cause: results });
        }

        await oauthConsentModel.deleteMany({ client: _id }, { session });
      },
    },
  });
}).group("OAuth");
