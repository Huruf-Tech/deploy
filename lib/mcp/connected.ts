import { ObjectId } from "mongodb";
import { Env } from "@/core/utils/env.ts";
import { Logger } from "@/core/utils/logger.ts";
import { createHashSync, SupportedHashAlg } from "@/core/utils/hash.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import type { TAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { requestInfo } from "@/lib/security/events.ts";
import { auditLater } from "@/lib/audit/audit.ts";
import { auditEventModel, type TAuditVia } from "@/schemas/security/audit.ts";

/**
 * The first time an app or key reaches the MCP server for a user, they're
 * told by email (PLAN §35.8): which app, when, from where, and where to
 * revoke it. Once per user and app: a fixed `_id` makes a second insert fail,
 * so two instances can't both send it. After 90 days unused it's news again.
 */

const KEEP_DAYS = 90;
const seen = new BoundedCache<string, true>({
  maxEntries: 10_000,
  ttlMs: 60 * 60_000,
});

export function onMcpUse(
  req: Request,
  session: TAuthSession,
  via: TAuditVia,
) {
  const app = via.id ? String(via.id) : "unnamed";
  const key = `${session.user._id}:${app}`;
  if (seen.get(key)) return;
  seen.set(key, true);
  auditLater(() => firstUse(req, session, via, key));
}

async function firstUse(
  req: Request,
  session: TAuthSession,
  via: TAuditVia,
  key: string,
) {
  const at = new Date();
  const info = requestInfo(req);
  try {
    await auditEventModel.insertOne({
      _id: new ObjectId(
        createHashSync(SupportedHashAlg.SHA_256, `mcp.connected:${key}`)
          .slice(0, 24),
      ),
      user: session.user._id,
      via,
      action: "mcp.connected",
      status: 200,
      ...info,
      at,
      expiresAt: new Date(at.getTime() + KEEP_DAYS * 86_400_000),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return; // known already
    throw error;
  }

  const named = session as TAuthSession & {
    apiKey?: { name?: string };
    oauthClient?: { name?: string; dynamic?: boolean };
  };
  const app = named.oauthClient?.name
    ? `${named.oauthClient.name}${
      named.oauthClient.dynamic ? " (unverified app)" : ""
    }`
    : named.apiKey?.name
    ? `API key "${named.apiKey.name}"`
    : "An app";
  if (!session.user.email) return;
  const page = new URL("/app", Env.getSync("BASE_URL")).toString();
  await Mailer.send({
    to: session.user.email,
    subject: `Huruf Deploy: ${app} connected as your AI assistant`,
    text: [
      `${app} started using Huruf Deploy's AI tools as you.`,
      [
        `At: ${at.toUTCString()}`,
        ...(info.ip ? [`From: ${info.ip}`] : []),
        ...(info.userAgent ? [`Client: ${info.userAgent}`] : []),
      ].join("\n"),
      `It can do only what you allowed it, within your own access. See it, and revoke it, under AI access in the dashboard: ${page}`,
      "If this wasn't you: revoke it there and change your password.",
    ].join("\n\n"),
  }).catch((e) => Logger.error(`[mcp] connection email not sent: ${e}`));
}
