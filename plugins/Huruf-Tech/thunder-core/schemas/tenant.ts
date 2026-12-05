import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

export const tenantInputSchema = z.object({
  name: z.string(),
  logo: z.url().optional(),
});

export const tenantSchema = tenantInputSchema.extend({
  /**
   * Set while a deletion is in flight (see `lib/deletion.ts`). The marker
   * lives here rather than only on the deletion record so the gates every
   * request passes through can refuse at no extra query cost.
   *
   * `deletionScheduledAt` is the end of the grace period — the date to show
   * the person — and `deletionRequest` points at the record.
   */
  deletionRequestedAt: z.coerce.date().nullish(),
  deletionScheduledAt: z.coerce.date().nullish(),
  deletionRequest: $objectId.nullish(),
  createdBy: $objectId,
  createdAt: z.date().optional().default(() => new Date()),
});

export const tenantModel = mongodb.db().collection<
  z.infer<typeof tenantSchema>
>("tenants");
