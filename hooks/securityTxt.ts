import type { THook } from "@/core/http/hooks.ts";
import { Env } from "@/core/utils/env.ts";

/**
 * `/.well-known/security.txt` (RFC 9116), so researchers report to us
 * directly. thunder-core owns the `.well-known` router, so it's answered here,
 * before that router's 404. Read from the process environment only, never the
 * database `envs`, so nobody can point reports elsewhere:
 * `SECURITY_CONTACT` (an email or URL; unset: no file), optional
 * `SECURITY_POLICY_URL`. Expires is always 180 days ahead.
 */

const EXPIRES_MS = 180 * 86_400_000;

const contactOf = (value: string) =>
  /^[^@\s]+@[^@\s]+$/.test(value) ? `mailto:${value}` : value;

export default {
  priority: 1_000,
  pre: ({ req, scope }) => {
    if (scope !== "wellKnown") return;
    const url = new URL(req.url);
    if (url.pathname !== "/.well-known/security.txt") return;
    const contacts = Env.listSync("SECURITY_CONTACT", true).filter(Boolean);
    if (!contacts.length) return;
    const policy = Env.getSync("SECURITY_POLICY_URL", true);
    const base = Env.getSync("BASE_URL", true) ?? url.origin;
    const lines = [
      ...contacts.map((c) => `Contact: ${contactOf(c)}`),
      `Expires: ${new Date(Date.now() + EXPIRES_MS).toISOString()}`,
      "Preferred-Languages: en, ar",
      `Canonical: ${new URL("/.well-known/security.txt", base)}`,
      ...(policy ? [`Policy: ${policy}`] : []),
    ];
    return new Response(lines.join("\n") + "\n", {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "public, max-age=86400",
      },
    });
  },
} satisfies THook;
