import z from "zod";
import { mongodb } from "@/database.ts";

export const accessControlPolicyInputSchema = z.object({
  name: z.string().max(100).describe("The name of the access control policy"),
  permissions: z.array(z.string()).describe(
    "The permissions associated with the access control policy",
  ),

  /**
   * What this policy lets an app do, in the words a person reading a consent
   * screen needs — "Deploy, restart and roll back", not `deploy.restart`.
   *
   * A policy name doubles as an OAuth scope name, so this is where a scope's
   * human description lives. `GET /oauth/client` hands it to the consent
   * screen; a scope with none is shown by name.
   */
  description: z.string().max(300).optional(),
});

export const accessControlPolicySchema = accessControlPolicyInputSchema.extend({
  createdAt: z.date().optional().default(() => new Date()),
  updatedAt: z.date().optional().default(() => new Date()),
});

export const accessControlPolicyModel = mongodb.db().collection<
  z.infer<typeof accessControlPolicySchema>
>("accessControlPolicies");
