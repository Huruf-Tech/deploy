import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

export enum OAuthClientType {
  Confidential = "confidential",
  Public = "public",
}

export const oauthClientInputSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(300).optional(),
  logo: z.url().optional(),
  type: z.enum(OAuthClientType),
  secret: z.string().optional().meta({ type: "hidden" }),
  allowedScopes: z.array(z.string().min(1).max(255)).optional().default([]),
  redirectUris: z.array(z.url()).optional().default([]),
  disabled: z.boolean().optional(),
});

export const oauthClientSchema = oauthClientInputSchema.extend({
  /**
   * Absent on a client that registered itself (RFC 7591): there is no person
   * behind it. The clients CRUD isolates on this field, which is also what
   * keeps self-registered clients out of the admin list.
   */
  createdBy: $objectId.optional(),

  /**
   * `dynamic` marks a client created by `POST /oauth/register` rather than by
   * a person. The consent screen shows those as unverified.
   */
  registeredBy: z.literal("dynamic").optional(),

  /** Last successful token exchange; only tracked for dynamic clients. */
  lastUsedAt: z.date().optional(),

  /**
   * TTL marker, so self-registration cleans up after itself without a cron.
   * Set 7 days out at registration and pushed 30 days past every token
   * exchange, so a client that registered and never connected disappears in a
   * week and an abandoned one a month after it stopped being used.
   */
  expiresAt: z.date().optional(),

  createdAt: z.date().optional().default(() => new Date()),
  updatedAt: z.date().optional().default(() => new Date()),
});

export const oauthClientModel = mongodb.db().collection<
  z.infer<typeof oauthClientSchema>
>("oauthClients");
