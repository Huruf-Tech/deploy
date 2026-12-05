import { ACManager } from "@/lib/accessControlManager.ts";

export const syncAccessControl = async () => {
  // Create access control policies
  const publicPolicy = await ACManager.resolvePolicy("public", [
    "index",
    "home",
    "wellKnown",
    "auth",
    "oauth",
    "me.get",
    // Self-service privacy rights: see, correct and delete your own data.
    // `me.del` only schedules the deletion - it still demands a recent
    // sign-in, and `USER_DELETION_SELF_SERVICE=false` turns it off.
    "me.del",
    "me.exportData",
    "me.setEmail",
    // Cancelling by the emailed link, which carries no session: requesting a
    // deletion revokes every credential the account had.
    "deletionRequests.cancel",
    // Payment gateways post here unauthenticated; `Wallet.onTopupWebhook`
    // is responsible for verifying the signature.
    "walletTopups.webhook",
  ]);
  const developerPolicy = await ACManager.resolvePolicy("developer", [
    "oauthClients",
    "apiKeys",
  ]);
  const iamPolicy = await ACManager.resolvePolicy("iam", [
    "tenants",
    "tenantMembers",
    "tenantInvites",
    "tenantMemberships.get",
    "accessControlPolicies.myPolicies",
    "accessControlPolicies.get",
  ]);
  const mediaPolicy = await ACManager.resolvePolicy("media", ["imageKit.auth"]);

  // An OAuth token's scopes are matched against POLICY NAMES by
  // `withAuthGuard`, so a standards-compliant client asking for
  // `openid profile email` would otherwise match no policy and be denied
  // every route. `openid` has to exist as a policy for the OIDC userinfo
  // endpoint to be reachable. `profile`/`email`/`phone` need no policy: they
  // only gate which claims come back, which the handler reads from the
  // consent, and an unmatched scope name is simply ignored.
  const openidPolicy = await ACManager.resolvePolicy("openid", [
    "oauth.userinfo",
  ]);
  const rootPolicy = await ACManager.resolvePolicy("root", ["*"]);

  // Attach access control policies with roles
  await ACManager.resolveRole("guest", [publicPolicy]);
  await ACManager.resolveRole("user", [
    publicPolicy,
    developerPolicy,
    iamPolicy,
    mediaPolicy,
    openidPolicy,
  ]);
  await ACManager.resolveRole("admin", [rootPolicy], {
    skipIntersection: true, // If Admin invites a member, the member should get Admin's policies (Limited) instead of intersected policies
  });
};

if (import.meta.main) {
  await syncAccessControl();

  Deno.exit();
}
