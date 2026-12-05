# thunder-core: OAuth changes for MCP clients

Requirements for the thunder-core plugin so that apps using the Model Context Protocol (MCP) — claude.ai connectors, ChatGPT, Cursor, Claude Code — can sign in to an app built on it. The first consumer is Huruf Deploy's MCP server at `/mcp` (its PLAN §34), and its audit log (PLAN §35) needs item 5.

thunder-core already provides most of what's needed: Authorization Code with S256 PKCE, refresh tokens with `offline_access`, discovery at `/.well-known/oauth-authorization-server` (with `code_challenge_methods_supported: ["S256"]`), consent, revocation and API keys. What's missing is below.

Everything here should stay **general**: no MCP- or Huruf-specific names in thunder-core. The app tells thunder-core what it protects and which scopes to offer.

---

## How an MCP client signs in (for orientation)

1. The client calls the app's MCP endpoint (`POST /mcp`) without a token and gets `401` with a `WWW-Authenticate` header naming a **protected resource metadata** URL (item 4).
2. It reads that metadata (item 2), which names the authorization server: thunder-core.
3. It reads `/.well-known/oauth-authorization-server`, finds `registration_endpoint`, and **registers itself** (item 1), getting a `client_id`.
4. It runs Authorization Code + PKCE, sending `resource=<MCP URL>` on authorize and token (item 3). The person sees the consent screen (item 7).
5. It calls `/mcp` with `Authorization: Bearer <access token>`, whose audience is the MCP URL.

---

## 1. Self-registration for clients (Dynamic Client Registration, RFC 7591)

**Endpoint:** `POST /oauth/register`. Public: no session, no API key. Advertise it as `registration_endpoint` in `createOAuthConfig()`.

**Request** (JSON):

| Field | Required | Notes |
|---|---|---|
| `redirect_uris` | yes | Array, at least one. |
| `client_name` | no | Shown on the consent screen. Max 100 characters. |
| `client_uri`, `logo_uri` | no | `https` only. |
| `grant_types` | no | Default `["authorization_code", "refresh_token"]`. Nothing else is accepted. |
| `response_types` | no | Default `["code"]`. Nothing else is accepted. |
| `token_endpoint_auth_method` | no | Default `"none"`. Only `"none"` is accepted: these are public clients using PKCE. |
| `scope` | no | Space-separated; each must be in the allowed list. Omitted: the whole allowed list. |

Unknown fields are ignored, not rejected (clients send `software_id`, `software_version`, `contacts` and more).

**Response:** `201`

```json
{
  "client_id": "…",
  "client_id_issued_at": 1764950400,
  "client_name": "Claude",
  "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none",
  "scope": "openid offline_access mcp.read mcp.operate mcp.manage"
}
```

No `client_secret`.

**Errors:** `400` with `{"error": "invalid_redirect_uri" | "invalid_client_metadata", "error_description": "…"}`; `429` when rate-limited.

**Rules:**

- **Redirect URIs:**
  - Only `https://…`, or loopback `http://localhost`, `http://127.0.0.1` and `http://[::1]` (any path).
  - No fragments or wildcards; custom schemes refused.
- **Loopback ports:** a loopback redirect URI matches on **any port** (RFC 8252 §7.3). Claude Code and Cursor pick a free port each time.
  - This also changes `validateOAuthParams`, which today compares the exact string.
  - For loopback hosts, compare scheme, host and path, ignoring the port.
- **Allowed scopes:** configured by the app (see Configuration).
  - `openid` and `offline_access` may always be included.
  - The stored client's `allowedScopes` is what it requested, or the whole list when it requested nothing.
- **Marking:** store dynamic clients distinctly, e.g. `registeredBy: "dynamic"`, `createdAt`, `lastUsedAt`. They have no owner user.
- **Abuse guards:**
  - A rate limit per IP, configurable, default 10 registrations an hour.
  - A cap on the total number of dynamic clients (configurable, default 10,000); past it, `429`.
  - **Cleanup without cron:** an `expiresAt` with a TTL index, set to 7 days at registration and pushed to 30 days after `lastUsedAt` on every token exchange. A client registered and never used disappears in a week, and an unused one after 30 days.
  - Deleting a client deletes its consents, so its tokens stop working.
- **Not in the admin list by default:** the existing `oauthClients` CRUD may hide dynamic clients unless asked, so they don't swamp it.

---

## 2. Protected resource metadata (RFC 9728)

**Endpoint:** served by thunder-core's `.well-known` router, because the host app's routes can't share that path (routes match by file name).

- **Paths:** `GET /.well-known/oauth-protected-resource/<resource path>`. For a resource `https://deploy.huruftech.com/mcp` that's `/.well-known/oauth-protected-resource/mcp`.
- **Also:** `GET /.well-known/oauth-protected-resource` (no suffix) returns the first registered resource. Clients try the suffixed path first.
- **Not found:** `404` for a path with no registered resource.

**Body:**

```json
{
  "resource": "https://deploy.huruftech.com/mcp",
  "authorization_servers": ["https://deploy.huruftech.com"],
  "scopes_supported": ["mcp.read", "mcp.operate", "mcp.manage", "offline_access"],
  "bearer_methods_supported": ["header"],
  "resource_name": "Huruf Deploy"
}
```

- `authorization_servers` is `[BASE_URL]` (the `issuer`).
- `resource` is `BASE_URL` + the path.

**Registration by the app** (preferred over an env, so it lives with the code that serves it):

```ts
OAuth2.addProtectedResource({
  path: "/mcp",
  name: "Huruf Deploy",
  scopes: ["mcp.read", "mcp.operate", "mcp.manage"],
});
```

Called once at startup by the host app. Several resources may be registered.

---

## 3. Resource indicators (RFC 8707)

- **Accepted on:**
  - `GET /oauth/authorize`;
  - `POST /oauth/token` with `grant_type=authorization_code`;
  - `POST /oauth/token` with `grant_type=refresh_token`.

  As a `resource` parameter: an absolute URI without a fragment.
- **Validated:** it must be a registered protected resource (item 2). Otherwise `400 {"error": "invalid_target"}`.
- **Carried through:**
  - The authorization code keeps it.
  - The token exchange must name the same resource, or none.
  - Refresh tokens keep it. A refresh may repeat it but never change it.
- **Audience:**
  - The access token is issued with `aud` = that resource.
  - Without `resource` nothing changes: `aud` stays `BASE_URL`, so existing clients are unaffected.
- **Exposed:** `verifyAccessToken()`, and so `withAuthSession()`, return the token's audience, so the protected endpoint can refuse a token minted for something else.

---

## 4. The 401 that sends clients to sign in

- **Where:** in the guard hook, which today answers `401` before the app's route runs. For a request to a path **at or under** a registered protected resource (e.g. `/mcp`, `/mcp/…`):
- **No credentials:** `401` with

  ```
  WWW-Authenticate: Bearer resource_metadata="https://deploy.huruftech.com/.well-known/oauth-protected-resource/mcp"
  ```
- **A bearer token that fails verification:** the same, plus `error="invalid_token"`.
- **A valid token whose audience isn't this resource:** the same `401` with `error="invalid_token"`.
- **Insufficient scope** (`403`): the app decides. thunder-core may offer a helper to build `WWW-Authenticate: Bearer error="insufficient_scope", scope="…"`.
- **Other paths behave exactly as today.**

---

## 5. Which credential made the request

`withAuthSession()` should also return what the request was signed in with, so apps can record and show it:

- **API key:** `apiKey: { _id, name }`. `APIKey.resolve` has the key; today it's dropped.
- **OAuth bearer token:** `oauthClient: { _id, name, dynamic: boolean }`. The consent's client is known; today it's dropped.
- **Cookie session:** neither.

The audit log uses these to show "via API key ci-deploy" or "via Claude (OAuth)". Nothing else depends on their shape.

---

## 6. Connected apps for the user

- `GET /oauth/consents`: the caller's own consents. For each: `_id`, client `_id` and `name`, `dynamic`, `scopes`, `createdAt`, `lastUsedAt`.
- `DELETE /oauth/consents/:id`: one of the caller's own. Revokes it everywhere (`revoke(…, { allSessions: true })`, then deletes the consent), so its access and refresh tokens stop at once.
- **Permissions:** both are open to any signed-in user, and only ever touch their own consents.

The host app's "AI access" page lists and revokes connected assistants through these.

---

## 7. Consent screen and CORS

- **Consent screen:**
  - **Dynamic clients** show **"Unverified app"**, with the redirect host: "After you allow it, you'll be sent back to claude.ai".
  - **Scopes are described in words**, not as raw names: "See your servers and projects", "Deploy, restart and roll back", "Create, change and delete projects, variables and domains". Take the description from the policy (a `description` field on policies), or a map the app passes in.
  - **Scopes are chosen:** each one can be ticked or unticked by the person, with `openid` and `offline_access` always kept. A token gets only what was granted.
- **CORS:** allow cross-origin requests without credentials (`Access-Control-Allow-Origin: *`, no cookies) on:
  - `/.well-known/*`
  - `POST /oauth/register`
  - `POST /oauth/token`
  - `POST /oauth/revoke`

  Browser-based MCP clients, such as the MCP Inspector, call them directly. `/oauth/authorize` stays a normal page.

---

## Configuration (all optional, with defaults)

| Setting | Default | Meaning |
|---|---|---|
| `OAUTH_DCR_ENABLED` | `false` | Turns on `/oauth/register` and `registration_endpoint`. |
| `OAUTH_DCR_SCOPES` | empty | Scopes a dynamic client may request (plus `openid`, `offline_access`). |
| `OAUTH_DCR_PER_IP_PER_HOUR` | `10` | Registrations per IP per hour. |
| `OAUTH_DCR_MAX_CLIENTS` | `10000` | Total dynamic clients. |

Protected resources are registered in code (`OAuth2.addProtectedResource`). Huruf Deploy will set:

```
OAUTH_DCR_ENABLED=true
OAUTH_DCR_SCOPES=mcp.read mcp.operate mcp.manage
```

The `mcp.*` policies themselves are created by Huruf Deploy (scopes are policy names in thunder-core).

---

## Checks when it's done

1. `GET /.well-known/oauth-authorization-server` lists `registration_endpoint` (when enabled) and still lists `code_challenge_methods_supported: ["S256"]`.
2. **Registration:**
   - With `redirect_uris: ["https://claude.ai/api/mcp/auth_callback"]`: `201` with a `client_id` and no secret.
   - With `http://evil.example/cb`: `400 invalid_redirect_uri`.
3. **Loopback:** registering `http://localhost:33418/callback` and then authorizing with `http://localhost:51234/callback` is accepted.
4. **Discovery:**
   - After the app calls `addProtectedResource({ path: "/mcp", … })`, `GET /.well-known/oauth-protected-resource/mcp` returns the metadata.
   - `GET /mcp` without a token returns `401` with the `WWW-Authenticate` header pointing at it.
5. **Resource indicators:**
   - Authorize and exchange with `resource=https://…/mcp`: the access token's `aud` is that URL. The same token on `/mcp` passes; on another protected resource it gets `401 invalid_token`.
   - `resource=https://other.example`: `400 invalid_target`.
6. **Existing clients** without `resource` keep working with `aud = BASE_URL`.
7. **Which credential:** `withAuthSession()` returns `apiKey` for an API-key request and `oauthClient` for a bearer token.
8. **Connected apps:** `GET /oauth/consents` lists a new consent. `DELETE` on it makes that client's access and refresh tokens fail at once.
9. **Cleanup:** a dynamic client never used is gone after 7 days (TTL), and so are its consents.
10. **End to end:** add `https://<app>/mcp` as a custom connector in claude.ai. It registers, shows the consent screen with "Unverified app" and the scopes, and connects.
