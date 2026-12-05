import type { ObjectId } from "mongodb";
import { Logger } from "@/core/utils/logger.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { requestInfo } from "@/lib/security/events.ts";

/**
 * Every change made through a cloud connection is emailed to the
 * connection's owner (owner, 2026-12-05): who did it, from where, and how to
 * cut off our access if it wasn't them. Never blocks or fails the request.
 */
export function tellCloudOwner(
  req: Request,
  connection: { user: ObjectId; name: string; accountId?: string },
  what: string,
) {
  void send(req, connection, what).catch((error) =>
    Logger.error(`[cloud] activity email not sent: ${error}`)
  );
}

async function send(
  req: Request,
  connection: { user: ObjectId; name: string; accountId?: string },
  what: string,
) {
  const [owner, session] = await Promise.all([
    userModel.findOne({ _id: connection.user }, { projection: { email: 1 } }),
    withAuthSession(req, true).catch(() => undefined),
  ]);
  if (!owner?.email) return;
  const by = session?.user;
  const { ip, userAgent } = requestInfo(req);
  const account = connection.accountId ? ` (AWS ${connection.accountId})` : "";
  await Mailer.send({
    to: owner.email,
    subject: `Huruf Deploy cloud: ${what}`,
    text: [
      `${what}.`,
      [
        `Connection: ${connection.name}${account}`,
        `By: ${by ? `${by.name || by.email} (${by.email})` : "unknown"}`,
        ...(ip ? [`From: ${ip}`] : []),
        ...(userAgent ? [`Browser: ${userAgent}`] : []),
        `At: ${new Date().toUTCString()}`,
      ].join("\n"),
      "If this wasn't you or someone you trust: change your password, and delete the connection's CloudFormation stack in AWS (or its access keys) to cut off Huruf Deploy at once.",
    ].join("\n\n"),
  });
}
