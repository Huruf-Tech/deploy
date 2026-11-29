import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

export const tenantInviteInputSchema = z.object({
  email: z.email(),
  role: z.string(),
  url: z.url(),
  /** Optional expiry for the membership this invite creates. */
  membershipExpiresAt: z.coerce.date().optional(),
});

export const tenantInviteSchema = tenantInviteInputSchema.extend({
  /**
   * Declared so it survives `createCRUD`'s `schema.parse`, which strips
   * anything the schema does not list.
   *
   * `routes/tenantInvites.ts` mints the `_id` in `beforeCreate` because the
   * invite URL embeds it (`.../invite/{{_id}}`). Without this field the id was
   * dropped before the insert, MongoDB generated a different one, and every
   * emailed link pointed at an invite that did not exist — while the id the
   * API returned was the real one, so it looked fine from the API.
   *
   * Do not remove. `tests/tenantInvites.integration_test.ts` fails if the
   * link and the stored invite ever disagree again.
   */
  _id: $objectId.optional(),

  tenant: $objectId,
  createdBy: $objectId,
  createdAt: z.date().optional().default(() => new Date()),
});

export const tenantInviteModel = mongodb.db().collection<
  z.infer<typeof tenantInviteSchema>
>("tenantInvites");
