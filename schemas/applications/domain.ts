import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/**
 * Where a custom domain is (PLAN §14, D43): added → (user clicks Check) →
 * checking ownership and DNS → issuing a certificate → verifying it answers
 * over HTTPS → active. `pending` waits for the user; `failed` names what
 * went wrong.
 */
export const $domainStatus = z.enum([
  "pending",
  "checking",
  "issuing",
  "verifying",
  "active",
  "failed",
]);

export const $domainChecks = z.object({
  /** `_huruf.<hostname>` TXT holds `huruf-verify=<token>`. */
  ownership: z.boolean(),
  /** The hostname resolves to the platform's ingress. */
  dns: z.boolean(),
  checkedAt: z.date(),
  /** What to fix, when a check failed. */
  detail: z.string().max(500).optional(),
});

/** Let's Encrypt certificate; the key is sealed under the domain's tenant. */
export const $domainCertificate = z.object({
  /** Leaf and chain, PEM. */
  pem: z.string(),
  keyEnc: z.string(),
  notAfter: z.date(),
  issuedAt: z.date(),
});

export const $domain = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  project: $objectId.meta({ ref: "projects" }),
  hostname: z.string().max(253),
  /** Ownership proof the user puts in DNS; unique per domain record. */
  token: z.string(),
  status: $domainStatus,
  /** Set once ownership and DNS passed: no other tenant can verify it then. */
  verifiedAt: z.date().optional(),
  /** While `checking` or `verifying`: when to look again, and until when. */
  nextCheckAt: z.date().optional(),
  checkUntil: z.date().optional(),
  checks: $domainChecks.optional(),
  error: z.string().max(500).optional(),
  certificate: $domainCertificate.optional(),
  /** When to order next: now while issuing, 30 days before expiry once active. */
  issueAt: z.date().optional(),
  /** Held by the instance placing an order. */
  issueLockedUntil: z.date().optional(),
  issueFailures: z.number().int().optional(),
  /** Recent orders, for the per-hour cap. */
  issueOrders: z.array(z.date()).optional(),
  /**
   * A free test domain under the platform's `APP_DOMAIN` (PLAN §14): live at
   * once, served with the platform's wildcard certificate, one per project.
   */
  appDomain: z.boolean().optional(),
  /** Served only from this server's replicas (PLAN §14); every server when absent. */
  server: $objectId.meta({ ref: "servers" }).optional(),
  /**
   * A login in front of it (Traefik basic auth). The password is generated
   * (192 bits), so its unsalted SHA-1, which Traefik checks in microseconds,
   * can't be reversed; it's shown once and never stored.
   */
  basicAuth: z.object({ username: z.string(), sha1: z.string() }).optional(),
  /** The public check (PLAN §39.4): when it's next due, and its latest result. */
  uptimeAt: z.date().optional(),
  uptime: z.object({
    ok: z.boolean(),
    failures: z.number().int().describe("Failed checks in a row"),
    ms: z.number().optional(),
    detail: z.string().optional(),
    at: z.date(),
  }).optional(),
  createdBy: $objectId.meta({ ref: "users" }),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type TDomain = z.output<typeof $domain>;

/** A login's user name: no `:` (it separates the password in Traefik's list). */
export const $loginUsername = z.string().min(1).max(64).regex(
  /^[A-Za-z0-9._@-]+$/,
  "Letters, digits and . _ @ - only",
);

export const domainModel = mongodb.db().collection<TDomain>("domains");

/**
 * Certificates of removed domains, by hostname (PLAN §14): the same tenant
 * adding the hostname again gets it back instead of a new order (Let's
 * Encrypt's rate limits). Each goes when it expires (TTL).
 */
export const certificateArchiveModel = mongodb.db().collection<{
  _id: string;
  tenant: TDomain["tenant"];
  certificate: z.output<typeof $domainCertificate>;
  archivedAt: Date;
}>("certificateArchive");

/**
 * The wildcard certificate for free test domains (`*.<APP_DOMAIN>`, PLAN
 * §14), by domain; sealed under the platform. `renewAt` also backs off
 * after a failed order.
 */
export const appCertificateModel = mongodb.db().collection<{
  _id: string;
  pem?: string;
  keyEnc?: string;
  notAfter?: Date;
  issuedAt?: Date;
  renewAt: Date;
  failures?: number;
  error?: string;
}>("appCertificates");

/** HTTP-01 answers, so any instance can reply to Let's Encrypt. */
export const acmeChallengeModel = mongodb.db().collection<
  { _id: string; keyAuthorization: string; expiresAt: Date }
>("acmeChallenges");

/** The platform's ACME account key per directory, sealed. */
export const acmeAccountModel = mongodb.db().collection<
  { _id: string; keyEnc: string; url?: string; createdAt: Date }
>("acmeAccounts");

/** Platform secrets made once and never rotated, sealed (e.g. `domainTokens`). */
export const platformSecretModel = mongodb.db().collection<
  { _id: string; valueEnc: string; createdAt: Date }
>("platformSecrets");

/** frps' TLS certificate, shared by every instance; agents trust it. */
export const tunnelCertModel = mongodb.db().collection<
  { _id: string; cert: string; keyEnc: string; createdAt: Date }
>("tunnelCerts");

/** One slot for the domain checker's piggybacked ticks (PLAN §3.4). */
export const domainJobSlotModel = mongodb.db().collection<
  { _id: number; nextRunAt: Date }
>("domainJobSlots");

/**
 * A workspace's Cloudflare connection (PLAN §14): a sign-in's tokens, or a
 * pasted API token, allowed to edit its zones' DNS, sealed under the
 * workspace. One per workspace (`_id`).
 */
export const cloudflareConnectionModel = mongodb.db().collection<{
  _id: TDomain["tenant"];
  /** The access token (a sign-in's, or the pasted API token). */
  tokenEnc: string;
  /** A sign-in: renews the access token before `expiresAt`. */
  refreshTokenEnc?: string;
  expiresAt?: Date;
  /** Zones the token reached when connected, for the dashboard. */
  zones: number;
  connectedBy: TDomain["createdBy"];
  connectedAt: Date;
}>("cloudflareConnections");
