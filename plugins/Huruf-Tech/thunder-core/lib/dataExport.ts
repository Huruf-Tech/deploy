import { ObjectId, WithId } from "mongodb";
import z from "zod";
import { mongodb } from "@/database.ts";
import { Response } from "@/core/http/response.ts";
import { userModel, userSchema } from "@/schemas/user.ts";
import { sessionModel } from "@/schemas/session.ts";
import { apiKeyModel } from "@/schemas/apiKey.ts";
import { oauthClientModel } from "@/schemas/oauthClient.ts";
import { oauthConsentModel } from "@/schemas/oauthConsent.ts";
import { tenantModel } from "@/schemas/tenant.ts";
import { tenantMemberModel } from "@/schemas/tenantMember.ts";
import { walletModel } from "@/schemas/wallet.ts";

export type TExportContext = {
  user: WithId<z.infer<typeof userSchema>>;
};

export type TExportHandler = (
  ctx: TExportContext,
) => unknown | Promise<unknown>;

/** The sections thunder-core fills in itself; a handler cannot take these. */
export const RESERVED_EXPORT_SECTIONS = [
  "generatedAt",
  "profile",
  "signInMethods",
  "sessions",
  "memberships",
  "apiKeys",
  "oauthClients",
  "consents",
  "wallets",
];

const handlers = new Map<string, TExportHandler>();

/**
 * Add a section to the data export. Call it once at start-up.
 *
 * ```typescript
 * registerExportHandler("orders", async ({ user }) =>
 *   await orderModel.find({ user: user._id }).toArray()
 * );
 * ```
 *
 * A handler that throws fails the whole export, deliberately: a partial
 * export handed to somebody exercising their right of access is worse than an
 * error, because nothing tells them a section is missing.
 */
export const registerExportHandler = (
  name: string,
  handler: TExportHandler,
) => {
  if (RESERVED_EXPORT_SECTIONS.includes(name)) {
    throw new Error(`'${name}' is a reserved export section name!`);
  }

  handlers.set(name, handler);

  return () => handlers.delete(name);
};

/** Test helper. */
export const clearExportHandlers = () => handlers.clear();

/**
 * Everything thunder-core holds about one user, as plain JSON.
 *
 * Secrets are left out rather than hashed: an API key's secret, a password
 * hash, a passkey's key material and an OAuth client secret are not the
 * person's data to receive, and handing them over in an export that travels
 * by email is its own breach.
 *
 * Synchronous and unpaginated. For an account big enough to matter, call this
 * from your own job and store the result — see the docs.
 */
export const exportUser = async (opts: {
  user: WithId<z.infer<typeof userSchema>> | ObjectId;
}) => {
  const user = opts.user instanceof ObjectId
    ? await userModel.findOne({ _id: opts.user })
    : opts.user;

  if (!user) throw Response.notFound("The user was not found!");

  const {
    phoneNumberVerificationCode: _code,
    ...profile
  } = user;

  const [accounts, sessions, memberships, apiKeys, clients, consents, wallets] =
    await Promise.all([
      mongodb.db().collection("accounts").find({
        userId: { $in: [user._id, user._id.toString()] },
      }).project({ providerId: 1, accountId: 1, createdAt: 1, updatedAt: 1 })
        .toArray(),
      sessionModel.find({ userId: user._id }).project({
        createdAt: 1,
        updatedAt: 1,
        expiresAt: 1,
        ipAddress: 1,
        userAgent: 1,
        device: 1,
      }).toArray(),
      tenantMemberModel.find({ user: user._id }).toArray(),
      apiKeyModel.find({ createdBy: user._id }).project({
        name: 1,
        scopes: 1,
        createdAt: 1,
        updatedAt: 1,
        expiresAt: 1,
        lastAccessAt: 1,
        accessCount: 1,
      }).toArray(),
      oauthClientModel.find({ createdBy: user._id }).project({
        name: 1,
        type: 1,
        redirectUris: 1,
        createdAt: 1,
      }).toArray(),
      oauthConsentModel.find({ createdBy: user._id }).project({
        client: 1,
        scopes: 1,
        resourceGrant: 1,
        createdAt: 1,
      }).toArray(),
      walletModel.find({ user: user._id }).toArray(),
    ]);

  // The tenant names, so a membership list means something to a human.
  const tenants = await tenantModel.find({
    _id: { $in: memberships.map((_) => _.tenant) },
  }).project<{ _id: ObjectId; name: string }>({ name: 1 }).toArray();

  const nameOf = new Map(tenants.map((_) => [_._id.toString(), _.name]));

  const sections: Record<string, unknown> = {
    generatedAt: new Date(),
    profile,
    // "Sign-in methods", not "accounts": these are the providers, no secrets.
    signInMethods: accounts,
    sessions,
    memberships: memberships.map((membership) => ({
      ...membership,
      tenantName: nameOf.get(membership.tenant.toString()),
    })),
    apiKeys,
    oauthClients: clients,
    consents,
    wallets,
  };

  for (const [name, handler] of handlers) {
    sections[name] = await handler({ user });
  }

  return sections;
};
