/** The MCP tiers (PLAN §34.3), in order. */
export const MCP_SCOPES = ["mcp.read", "mcp.operate", "mcp.manage"] as const

/** A tier in words, as the consent screen says it. */
export const scopeLabel = (t: (k: string) => string, scope: string) =>
  ({
    "mcp.read": t("See and debug"),
    "mcp.operate": t("Deploy, restart, roll back"),
    "mcp.manage": t("Create, change, delete"),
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
