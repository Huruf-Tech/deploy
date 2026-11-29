import { ObjectId } from "mongodb";
import { Logger } from "@/core/utils/logger.ts";
import { Env } from "@/core/utils/env.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { onSecurityEvent } from "@/lib/monitoring/alerts.ts";
import {
  securityEventModel,
  type TSecurityEvent,
} from "@/schemas/security/security.ts";

/** Listed in `ATTACK_MODE_ADMINS` (PLAN §31.1): they run attack mode and hear about events. */
export const attackModeAdmins = () =>
  Env.listSync("ATTACK_MODE_ADMINS", true)
    .filter((id) => /^[a-f0-9]{24}$/.test(id))
    .map((id) => new ObjectId(id));

export const requestInfo = (req: Request) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ?? undefined;
  const userAgent = req.headers.get("user-agent")?.slice(0, 300);
  return {
    ...(ip ? { ip } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
};

const describe = (event: TSecurityEvent) =>
  [
    event.kind,
    event.detail,
    event.user && `user ${event.user}`,
    event.impersonatedBy && `impersonated by ${event.impersonatedBy}`,
    event.tenant && `workspace ${event.tenant}`,
    event.server && `server ${event.server}`,
    event.ip && `from ${event.ip}`,
  ].filter(Boolean).join(", ");

/** The platform's `security` rules, or an email to the listed admins when there are none. */
async function alert(id: ObjectId, event: TSecurityEvent) {
  const text = describe(event);
  if (await onSecurityEvent(id, text)) return;
  const admins = await userModel.find({ _id: { $in: attackModeAdmins() } }, {
    projection: { email: 1 },
    limit: 20,
  }).toArray();
  await Promise.all(admins.map((admin) =>
    admin.email &&
    Mailer.send({
      to: admin.email,
      subject: `Security (${event.severity}): ${event.kind}`,
      text,
    })
  ));
}

/**
 * Records a tripwire or attack mode event (PLAN §31.2); high and critical
 * ones are sent at once. Never throws: a tripwire must not break the request
 * it is watching.
 */
export async function recordSecurityEvent(
  event: Omit<TSecurityEvent, "at">,
  req?: Request,
) {
  const doc = { ...event, ...(req ? requestInfo(req) : {}), at: new Date() };
  try {
    const { insertedId } = await securityEventModel.insertOne(doc);
    Logger.warn(`[security] ${describe(doc)}`);
    if (doc.severity !== "info") {
      await alert(insertedId, doc).catch((error) =>
        Logger.error(`[security] alert not sent: ${error}`)
      );
    }
    return insertedId;
  } catch (error) {
    Logger.error(`[security] event not recorded: ${describe(doc)}: ${error}`);
  }
}
