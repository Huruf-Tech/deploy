/** The MCP tiers (PLAN §34.3), in order. */
export const MCP_SCOPES = [
  "mcp.read",
  "mcp.operate",
  "mcp.manage",
  "mcp.shell",
] as const

/** A tier in words, as the consent screen says it. */
export const scopeLabel = (t: (k: string) => string, scope: string) =>
  ({
    "mcp.read": t("See and debug"),
    "mcp.operate": t("Deploy, restart, roll back"),
    "mcp.manage": t("Create, change, delete"),
    // Never by default: each server is unlocked with the person's 2FA code (§34.10).
    "mcp.shell": t("Run commands, after you give it a 2FA code"),
  })[scope] ?? scope

/** A new key's secret: 32 random bytes, URL-safe. */
export function encodeSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return (
    "hd_mcp_" +
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "")
  )
}
