import { accessControlModel } from "../schemas/accessControl.ts";
import { accessControlPolicyModel } from "../schemas/accessControlPolicy.ts";
import { tenantInviteModel } from "../schemas/tenantInvite.ts";
import { tenantMemberModel } from "../schemas/tenantMember.ts";
import { tenantModel } from "../schemas/tenant.ts";
import { envModel } from "../schemas/env.ts";
import { oauthConsentModel } from "../schemas/oauthConsent.ts";
import { oauthClientModel } from "../schemas/oauthClient.ts";
import { jwkModel } from "../schemas/jwk.ts";
import { apiKeyModel } from "@/schemas/apiKey.ts";
import { walletModel } from "@/schemas/wallet.ts";
import { walletLedgerModel } from "@/schemas/walletLedger.ts";
import { walletTopupModel } from "@/schemas/walletTopup.ts";
import { deletionRequestModel } from "@/schemas/deletionRequest.ts";
import { requestLimitModel } from "@/schemas/requestLimit.ts";

export const syncDBIndexes = async () => {
  await Promise.allSettled([
    envModel.createIndex({
      key: 1,
    }, {
      name: "key",
      background: true,
      unique: true,
    }),
    tenantInviteModel.createIndex({
      email: 1,
      tenant: 1,
    }, {
      name: "uniqueInvite",
      background: true,
      unique: true,
    }),
    tenantMemberModel.createIndex({
      tenant: 1,
      user: 1,
    }, {
      name: "uniqueMember",
      background: true,
      unique: true,
    }),
    // The tenants CRUD is isolated by `createdBy`, and the creation gate
    // counts by it, so every one of those was a collection scan.
    tenantModel.createIndex({
      createdBy: 1,
    }, {
      name: "tenantsByCreator",
      background: true,
    }),
    oauthConsentModel.createIndex({
      client: 1,
      createdBy: 1,
    }, {
      name: "uniqueConsentPerClient",
      background: true,
      unique: true,
    }),
    // Self-registration cleans up after itself through this one: a client
    // that registered and never exchanged a token is swept at 7 days, an
    // abandoned one 30 days after its last. Without the index nothing expires
    // and the collection grows for as long as the endpoint is open.
    oauthClientModel.createIndex({
      expiresAt: 1,
    }, {
      name: "dynamicClientTtl",
      background: true,
      expireAfterSeconds: 0,
    }),
    // `OAuth2.register` counts dynamic clients against the cap on every
    // registration.
    oauthClientModel.createIndex({
      registeredBy: 1,
    }, {
      name: "dynamicClients",
      background: true,
      sparse: true,
    }),
    // Keeps there being exactly one signing key. NOTE: this build fails if the
    // collection already holds duplicates from before `resolveJWKs` was made
    // atomic — `Promise.allSettled` swallows that. Reads are deterministic
    // regardless (oldest wins), so de-duplicate by hand and re-run.
    jwkModel.createIndex({
      singleton: 1,
    }, {
      name: "singleJwk",
      background: true,
      unique: true,
    }),
    accessControlModel.createIndex({
      role: 1,
    }, {
      name: "uniqueAC",
      background: true,
      unique: true,
    }),
    accessControlPolicyModel.createIndex({
      name: 1,
    }, {
      name: "uniquePolicy",
      background: true,
      unique: true,
    }),
    apiKeyModel.createIndex({
      secret: 1,
    }, {
      name: "findBySecret",
      background: true,
    }),
    walletModel.createIndex(
      { tenant: 1, currency: 1 },
      {
        name: "uniqueWallet",
        background: true,
        unique: true,
      },
    ),
    walletLedgerModel.createIndex(
      { idempotencyKey: 1, type: 1 },
      {
        name: "uniqueIdempotencyKey",
        background: true,
        unique: true,
      },
    ),
    walletLedgerModel.createIndex(
      { reference: 1, type: 1 },
      {
        name: "uniqueReference",
        background: true,
        unique: true,
      },
    ),
    // A gateway webhook finds its top-up by providerRef; a duplicate would
    // make settlement ambiguous.
    walletTopupModel.createIndex(
      { providerRef: 1 },
      {
        name: "uniqueProviderRef",
        background: true,
        unique: true,
        sparse: true,
      },
    ),
    walletTopupModel.createIndex(
      { tenant: 1, status: 1 },
      {
        name: "topupsByTenant",
        background: true,
      },
    ),
    // Makes "reuse instead of charging again" race-proof: a second concurrent
    // attempt loses the insert and reads the winner's row.
    walletTopupModel.createIndex(
      { idempotencyKey: 1 },
      {
        name: "uniqueTopupIdempotencyKey",
        background: true,
        unique: true,
        sparse: true,
      },
    ),
    // Every gate asks "is this user/tenant being deleted", and the runner
    // sweeps by status and date.
    deletionRequestModel.createIndex(
      { kind: 1, target: 1, status: 1 },
      {
        name: "deletionsByTarget",
        background: true,
      },
    ),
    deletionRequestModel.createIndex(
      { status: 1, graceEndsAt: 1 },
      {
        name: "deletionsByGrace",
        background: true,
      },
    ),
    deletionRequestModel.createIndex(
      { status: 1, purgeAt: 1 },
      {
        name: "deletionsByPurge",
        background: true,
      },
    ),
    // The emailed cancel link resolves a record by this and nothing else.
    deletionRequestModel.createIndex(
      { cancelToken: 1 },
      {
        name: "uniqueCancelToken",
        background: true,
        unique: true,
        sparse: true,
      },
    ),
    // Rate limiting counts by key on every attempt, so this one is load
    // bearing rather than an optimisation.
    requestLimitModel.createIndex(
      { key: 1 },
      {
        name: "uniqueLimitKey",
        background: true,
        unique: true,
      },
    ),
    // Nothing reads a window once it has rolled over; let MongoDB sweep them.
    requestLimitModel.createIndex(
      { startedAt: 1 },
      {
        name: "limitWindowTtl",
        background: true,
        expireAfterSeconds: 86_400,
      },
    ),
  ]);
};

if (import.meta.main) {
  await syncDBIndexes();

  Deno.exit();
}
