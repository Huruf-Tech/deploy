import { ObjectId } from "mongodb";
import { Env } from "@/core/utils/env.ts";
import { Logger } from "@/core/utils/logger.ts";
import { mongodb } from "@/database.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";

/**
 * Huruf Deploy's emails, branded. thunder-core sends its account emails
 * (sign-in, verification, invites, deletion) with bare HTML; our own code
 * sends plain subject-and-text notices. `installHurufEmails` wraps
 * `Mailer.send` (thunder-core's file stays as it is):
 * - thunder-core's known templates get our words, button and layout;
 * - an email without a template keeps its words, laid out the same way;
 * - anything else, or a rendering failure, goes out as it came.
 * English only for now.
 */

type TWords = {
  subject: string;
  preheader: string;
  headline: string;
  intro: string;
  button?: string;
  reason: string;
};
type TData = Record<string, unknown> & { to: string; url?: string };
export type TBranded = { subject: string; html: string; text: string };

const PRODUCT = "Huruf Deploy";
const ORANGE = "#ff6900";
const INK = "#0a0a0a";

const COPY = {
  verify: {
    subject: "Confirm your email for Huruf Deploy",
    preheader: "One click to confirm it's you.",
    headline: "Confirm your email address",
    intro:
      "Confirm that this is your email address to finish setting up your Huruf Deploy account.",
    button: "Confirm email",
    reason:
      "You're receiving this because this address was used for a Huruf Deploy account. If that wasn't you, ignore this email.",
  },
  verifyChange: {
    subject: "Confirm your new email for Huruf Deploy",
    preheader: "Confirm it to make this your Huruf Deploy email.",
    headline: "Confirm your new email address",
    intro:
      "Open the link below to make this the email address of your Huruf Deploy account. Until you do, your old address stays.",
    button: "Confirm new email",
    reason:
      "You're receiving this because someone asked to move a Huruf Deploy account to this address. If that wasn't you, ignore this email.",
  },
  reset: {
    subject: "Reset your Huruf Deploy password",
    preheader: "Choose a new password.",
    headline: "Reset your password",
    intro:
      "Someone asked to reset the password of your Huruf Deploy account. Choose a new one with the button below. The link works for a short time only.",
    button: "Choose a new password",
    reason:
      "If you didn't ask for this, ignore this email: your password stays as it is.",
  },
  magicLink: {
    subject: "Your Huruf Deploy sign-in link",
    preheader: "Sign in with one click.",
    headline: "Sign in to Huruf Deploy",
    intro:
      "Use the button below to sign in. The link works once and expires soon.",
    button: "Sign in",
    reason:
      "If you didn't try to sign in, ignore this email. Nobody can sign in without this link.",
  },
  invite: {
    subject: "You're invited to {workspace} on Huruf Deploy",
    preheader: "Join {workspace} and deploy with the team.",
    headline: "Join {workspace}",
    intro:
      "{inviter} invited you to the {workspace} workspace on Huruf Deploy.\n\nAccept the invite to sign in, or create your account, and see its projects and servers.",
    button: "Accept the invite",
    reason:
      "You're receiving this because someone invited this address to a Huruf Deploy workspace. If you don't know them, ignore this email.",
  },
  deletion: {
    subject: "Your Huruf Deploy account will be deleted",
    preheader: "You can still keep it until {date}.",
    headline: "Your account is scheduled for deletion",
    intro:
      "We'll delete your Huruf Deploy account and its personal information on {date}. You've been signed out everywhere.\n\nChanged your mind? Keep your account with the button below, or sign in again before then.",
    button: "Keep my account",
    reason:
      "You're receiving this because a deletion was asked for this account. If it wasn't you, keep your account and change your password.",
  },
  emailChange: {
    subject: "Your Huruf Deploy email is being changed",
    preheader: "To {email}, once it's confirmed.",
    headline: "Your email address is changing",
    intro:
      "Someone asked to change the email address of your Huruf Deploy account to {email}. It changes once that address is confirmed.\n\nIf this wasn't you, reset your password now and review your account.",
    button: "Open Huruf Deploy",
    reason:
      "You're receiving this because this is your Huruf Deploy account's address. We always tell the old address when it changes.",
  },
} satisfies Record<string, TWords>;

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** `{key}` placeholders filled; values lose braces so nothing re-reads them. */
const put = (words: TWords, values: Record<string, string>): TWords =>
  Object.fromEntries(
    Object.entries(words).map(([k, v]) => [
      k,
      v.replace(
        /\{(\w+)\}/g,
        (_, key: string) => (values[key] ?? "").replace(/[{}]/g, ""),
      ),
    ]),
  ) as TWords;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Escaped, with links clickable: our notices carry dashboard links in their text. */
const linked = (s: string) =>
  esc(s).replace(
    /https?:\/\/[^\s<]+[^\s<.,;:)!?]/g,
    (url) => `<a href="${url}" style="color:${INK};">${url}</a>`,
  );

const paragraphs = (s: string) =>
  s.trim().split(/\n{2,}/).map((p) =>
    `<p style="margin:0 0 16px;">${p.split("\n").map(linked).join("<br>")}</p>`
  ).join("");

/** Whether a verification link is better-auth's change-email one (its token names the new address). */
function isEmailChange(url: string) {
  try {
    const token = new URL(url).searchParams.get("token") ?? "";
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return typeof payload?.updateTo === "string";
  } catch {
    return false;
  }
}

/** The workspace and the person behind an invite link (`…/invite/<id>`). */
async function inviteOf(url: string) {
  const id = url.match(/invite\/([a-f0-9]{24})/)?.[1];
  if (!id) return null;
  const db = mongodb.db();
  const invite = await db.collection("tenantInvites").findOne(
    { _id: new ObjectId(id) },
    { projection: { tenant: 1, createdBy: 1 } },
  );
  if (!invite) return null;
  const [tenant, inviter] = await Promise.all([
    db.collection("tenants").findOne({ _id: invite.tenant }, {
      projection: { name: 1 },
    }),
    db.collection("users").findOne({ _id: invite.createdBy }, {
      projection: { name: 1 },
    }),
  ]);
  return { workspace: str(tenant?.name), inviter: str(inviter?.name) };
}

const dateWords = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  return isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
};

/** Each thunder-core template's words and button, from what it sends. */
const BUILD: Record<
  string,
  (
    data: TData,
    base: string,
  ) =>
    | { words: TWords; url?: string }
    | Promise<{ words: TWords; url?: string }>
> = {
  emailVerificationRequest: (data) => ({
    words: data.url && isEmailChange(data.url)
      ? COPY.verifyChange
      : COPY.verify,
    url: data.url,
  }),
  resetPasswordRequest: (data) => ({ words: COPY.reset, url: data.url }),
  magicLinkAuth: (data) => ({ words: COPY.magicLink, url: data.url }),
  tenantInvite: async (data) => {
    const invite = data.url ? await inviteOf(data.url) : null;
    return {
      words: put(COPY.invite, {
        workspace: invite?.workspace || "a workspace",
        inviter: invite?.inviter || "A teammate",
      }),
      url: data.url,
    };
  },
  accountDeletionRequested: (data) => {
    const words = put(COPY.deletion, { date: dateWords(str(data.scheduled)) });
    return data.url ? { words, url: data.url } : {
      words: {
        ...words,
        intro: words.intro.replace(
          /Changed your mind\?.*$/s,
          "Changed your mind? Sign in again before then to keep your account.",
        ),
        button: undefined,
      },
    };
  },
  emailChangeRequested: (data, base) => ({
    words: put(COPY.emailChange, { email: str(data.newEmail) }),
    url: `${base}/app`,
  }),
};

/** The layout: logo, headline, words, button, the link spelled out, why they got it. */
export function layout(
  words: Omit<TWords, "subject"> & { subject?: string },
  url: string | undefined,
  base: string,
): Omit<TBranded, "subject"> {
  const host = base ? new URL(base).host : "";
  const button = url && words.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="border-radius:10px;background:${ORANGE};">
<a href="${
      esc(url)
    }" style="display:inline-block;padding:12px 22px;font-weight:600;font-size:15px;color:${INK};text-decoration:none;border-radius:10px;">${
      esc(words.button)
    }</a>
</td></tr></table>
<p style="margin:0 0 24px;font-size:13px;color:#737373;">Or paste this link into your browser:<br><a href="${
      esc(url)
    }" style="color:#525252;word-break:break-all;">${esc(url)}</a></p>`
    : "";
  const html = `<!DOCTYPE html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${
    esc(words.headline)
  }</title></head>
<body style="margin:0;padding:0;background:#f5f5f5;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${
    esc(words.preheader)
  }</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Geist,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#404040;">
<tr><td style="padding:0 4px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;"><img src="${
    esc(base)
  }/app/logo-light.png" width="28" height="28" alt="" style="display:block;border:0;"></td>
<td style="vertical-align:middle;padding-left:10px;font-size:16px;font-weight:600;color:${INK};">${PRODUCT}</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e5e5e5;border-radius:10px;padding:32px;font-size:15px;line-height:1.6;">
<div style="height:4px;width:40px;background:${ORANGE};border-radius:2px;margin:0 0 20px;"></div>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600;color:${INK};">${
    esc(words.headline)
  }</h1>
${paragraphs(words.intro)}
${button}
<p style="margin:0;padding-top:16px;border-top:1px solid #e5e5e5;font-size:13px;color:#737373;">${
    linked(words.reason)
  }</p>
</td></tr>
<tr><td style="padding:20px 4px;font-size:12px;color:#a3a3a3;">${PRODUCT}${
    host
      ? ` · <a href="${esc(base)}" style="color:#a3a3a3;">${esc(host)}</a>`
      : ""
  }</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    words.headline,
    words.intro.trim(),
    url ? `${words.button ? `${words.button}: ` : ""}${url}` : "",
    words.reason,
    `— ${PRODUCT}`,
  ].filter(Boolean).join("\n\n");
  return { html, text };
}

const baseUrl = async () =>
  ((await Env.get("BASE_URL", true)) ?? "").replace(/\/+$/, "");

/** A thunder-core template in our design, or null when it isn't one we know. */
export async function renderTemplate(
  template: string,
  data: TData,
): Promise<TBranded | null> {
  const build = BUILD[template];
  if (!build) return null;
  const base = await baseUrl();
  const { words, url } = await build(data, base);
  return { subject: words.subject, ...layout(words, url, base) };
}

/** Our own plain notice (subject and text) in the same design; its words unchanged. */
export async function renderNotice(subject: string, text: string) {
  return layout(
    {
      preheader: text.trim().split("\n")[0],
      headline: subject,
      intro: text,
      reason: "An automated message from Huruf Deploy.",
    },
    undefined,
    await baseUrl(),
  );
}

let installed = false;

/**
 * Installed once at startup (serve.ts). A person always gets their email:
 * when ours can't be rendered, thunder-core's or the sender's own goes out.
 */
export function installHurufEmails() {
  if (installed) return;
  installed = true;
  const send = Mailer.send.bind(Mailer);
  Mailer.send = async (data) => {
    let branded: TBranded | null = null;
    try {
      if (data.template) {
        branded = await renderTemplate(data.template, data as TData);
      } else if (data.text && !data.html) {
        const subject = data.subject ?? PRODUCT;
        branded = { subject, ...await renderNotice(subject, data.text) };
      }
    } catch (error) {
      Logger.warn(`[emails] sent unbranded: ${error}`);
    }
    // Sent once either way: a failed send is the caller's, never retried here.
    return await send(branded ? { to: data.to, ...branded } : data);
  };
}
