import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

export const userSchema = z.object({
  name: z.string().meta({ canFilter: true, label: "Name" }),
  image: z.url().optional(),
  email: z.email().meta({ canFilter: true, label: "Email" }),
  fcmTokens: z.array(z.string()).optional(),
  emailVerified: z.boolean().meta({ canFilter: true, label: "Email Verified" }),
  phoneNumber: z.e164().optional().meta({
    canFilter: true,
    label: "Phone Number",
  }),
  phoneNumberVerified: z.boolean().optional(),
  phoneNumberVerificationCode: z.string().optional(),
  phoneNumberVerificationRequestAt: z.date().optional(),
  role: z.string().meta({ canFilter: true, label: "Role" }),

  /**
   * Written by better-auth's admin plugin (`auth.api.banUser`). Declared here
   * so our own code can see a ban at all — without these fields the schema
   * stripped them and nothing in thunder-core could tell a banned user from
   * any other.
   *
   * Nullish, not optional: `unbanUser` sets them to `null` rather than
   * removing them, and `.optional()` rejects null.
   */
  banned: z.boolean().nullish().meta({ canFilter: true, label: "Banned" }),
  banReason: z.string().nullish(),
  banExpires: z.coerce.date().nullish(),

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
  createdAt: z.date().meta({ canFilter: true, label: "Created At" }),
  updatedAt: z.date(),
});

/**
 * Whether a user is barred right now.
 *
 * better-auth only consults `banned` when a session is **created**, and
 * `auth.api.banUser` deletes the user's existing sessions — so cookie and
 * OAuth-bearer requests stop working as a side effect of those sessions
 * vanishing, not because anything checks the ban. An API key has no session
 * behind it, so nothing stopped it at all.
 *
 * Checking the flag directly also means a ban holds when `banned` was set
 * straight in the database rather than through `banUser`.
 */
export const isUserBanned = (
  user: { banned?: boolean | null; banExpires?: Date | null },
  now = Date.now(),
) => {
  if (!user.banned) return false;

  // An elapsed ban is stale; better-auth clears it on the next sign-in.
  if (user.banExpires && new Date(user.banExpires).getTime() <= now) {
    return false;
  }

  return true;
};

export const userModel = mongodb.db().collection<
  z.infer<typeof userSchema>
>("users");
