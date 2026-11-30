import { Env } from "@/core/utils/env.ts";
import disposableList from "disposable-email-domains" with { type: "json" };

/**
 * Known disposable / temporary email providers.
 *
 * The seed is the community-maintained
 * {@link https://github.com/disposable-email-domains/disposable-email-domains}
 * dataset (~3.8k domains), bumped by updating the package version. Extend it
 * per deployment with `BETTER_AUTH_BLOCKED_EMAIL_DOMAINS` (a comma list).
 *
 * Email verification already stops *fake* addresses (they can never confirm);
 * this stops *temporary* ones, which can.
 */
const DISPOSABLE_DOMAINS = new Set(disposableList as string[]);

const domainOf = (email: string): string =>
  email.trim().toLowerCase().split("@").at(-1) ?? "";

/** A domain is blocked if it, or any parent of it, is in `blocklist`. */
const isBlocked = (domain: string, blocklist: Set<string>): boolean => {
  // Walk from the full host up through its parents (`a.b.mailinator.com` →
  // `b.mailinator.com` → `mailinator.com`), so subdomains of a blocked domain
  // are caught with a few O(1) lookups instead of scanning ~120k entries.
  let candidate = domain;

  while (candidate) {
    if (blocklist.has(candidate)) return true;

    const dot = candidate.indexOf(".");
    if (dot === -1) break;

    candidate = candidate.slice(dot + 1);
  }

  return false;
};

/**
 * Whether `email` uses a known disposable/temporary provider — the built-in
 * list plus anything in `BETTER_AUTH_BLOCKED_EMAIL_DOMAINS`.
 */
export const isDisposableEmail = (email: string): boolean => {
  const domain = domainOf(email);

  if (!domain) return false;

  if (isBlocked(domain, DISPOSABLE_DOMAINS)) return true;

  const extra = new Set(
    Env.listSync("BETTER_AUTH_BLOCKED_EMAIL_DOMAINS").map((d) =>
      d.trim().toLowerCase()
    ).filter(Boolean),
  );

  return isBlocked(domain, extra);
};
