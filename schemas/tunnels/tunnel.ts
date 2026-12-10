import z from "zod";
import type { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/**
 * Tunnels (PLAN §38): a port on a member's computer, public at
 * `<name>.<TUNNEL_DOMAIN>` while their SSH connection to the gateway lasts.
 */

/** One DNS label, at most 24 characters, so it can't look like a code. */
export const $tunnelName = z.string().min(1).max(24).regex(
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/,
  "Lowercase letters, digits and dashes",
);

/** A visitor's password: Traefik's basic auth, as custom domains' login (§14). */
const $basicAuth = z.object({ username: z.string(), sha1: z.string() });

export const $tunnel = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  user: $objectId.meta({ ref: "users" }),
  name: $tunnelName,
  hostname: z.string(),
  /** The gateway's port for it, on the ingress network. */
  port: z.number().int(),
  /** The member's app port on their computer, when a code said it. */
  localPort: z.number().int().optional(),
  /** Closed: by Ctrl+C or a disconnect, from the dashboard, or by a rule. */
  status: z.enum(["open", "closed"]),
  via: z.enum(["code", "key"]),
  keyFingerprint: z.string().optional(),
  basicAuth: $basicAuth.optional(),
  /** The member's address as the gateway saw it. */
  remote: z.string().optional(),
  bytesIn: z.number().int().default(0),
  bytesOut: z.number().int().default(0),
  openedAt: z.date(),
  /** The gateway's last report that it still holds it. */
  lastSeenAt: z.date(),
  closedAt: z.date().optional(),
  closedBy: $objectId.optional(),
  /** Why it closed when someone or a rule closed it. */
  reason: z.string().max(200).optional(),
});
export type TTunnel = z.output<typeof $tunnel>;
export const tunnelModel = mongodb.db().collection<TTunnel>("tunnels");

/** A one-time code (§38.2): only its hash is kept; it carries the tunnel's settings. */
export type TTunnelCode = {
  _id: string; // SHA-256 of the code
  tenant: ObjectId;
  user: ObjectId;
  name?: string;
  /** The app's port on the member's computer, as the command forwards it. */
  port?: number;
  basicAuth?: z.output<typeof $basicAuth>;
  expiresAt: Date;
  usedAt?: Date;
};
export const tunnelCodeModel = mongodb.db().collection<TTunnelCode>(
  "tunnelCodes",
);

/** A member's SSH public key for tunnels without a code (§38.2). */
export const $sshKey = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  user: $objectId.meta({ ref: "users" }),
  name: z.string().min(1).max(60),
  /** `ssh-ed25519 AAAA…`, without the comment. */
  publicKey: z.string().max(2_000),
  /** `SHA256:…`, as `ssh-keygen -l` prints it: unique, so a key names one member. */
  fingerprint: z.string(),
  createdAt: z.date(),
});
export type TSshKey = z.output<typeof $sshKey>;
export const sshKeyModel = mongodb.db().collection<TSshKey>("sshKeys");

/** What the gateway last said about itself: its host key, and when. */
export const tunnelGatewayModel = mongodb.db().collection<
  { _id: string; hostKey: string; seenAt: Date }
>("tunnelGateway");
