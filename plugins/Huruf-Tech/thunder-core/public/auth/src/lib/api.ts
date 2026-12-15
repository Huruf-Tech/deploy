/**
 * Origin of the Thunder backend. An empty `VITE_API_ORIGIN` (production) means
 * the app is served from the same origin as the API.
 */
export const apiOrigin =
  import.meta.env.VITE_API_ORIGIN || window.location.origin;

export type TAppBranding = {
  name: string;
  description?: string;
  icon?: string;
  logo?: string;
  homepageURL?: string;
  /** "Back" target on the account page when no return URL is given. */
  dashboardURL?: string;
  termsURL?: string;
  privacyURL?: string;
  supportEmail?: string;
  hidePoweredBy?: boolean;
  /** Background image of the sign-in brand panel. */
  heroImage?: string;
  /** Headline of the sign-in brand panel. */
  heroTitle?: string;
  theme?: Record<`--${string}`, string>;
};

/** Capability flags the backend can enable for this deployment. */
export type TCapability =
  | "signup"
  | "email"
  | "passkey"
  | "2fa"
  | "magicLink"
  | "multiSession"
  | (string & {});

async function getJSON<T>(
  path: string,
  init?: Pick<RequestInit, "headers" | "credentials">,
): Promise<T> {
  const res = await fetch(new URL(path, apiOrigin), { method: "GET", ...init });

  if (!res.ok) {
    throw new Error(
      (await res.text()) || `Request failed with status ${res.status}`,
    );
  }

  return (await res.json()) as T;
}

/**
 * What the consent screen needs about the app asking for access.
 *
 * Read from `/oauth/client` rather than the clients CRUD: that one is scoped
 * to whoever owns the client, and a client that registered itself has no
 * owner at all — so the screen could otherwise only show a redirect host.
 */
export type TOAuthClientInfo = {
  _id: string;
  name: string;
  description?: string;
  logo?: string;
  /** Registered itself, so nobody has vouched for it. */
  dynamic: boolean;
  /** Whether the request's `redirect_uri` is one the client registered. */
  redirectAllowed: boolean;
  /** The requested scopes, described in words where the app has described them. */
  scopes: { name: string; description?: string }[];
};

export const getOAuthClient = (query: {
  client_id: string;
  scope?: string;
  redirect_uri?: string;
}) => {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value) search.set(key, value);
  }

  return getJSON<TOAuthClientInfo>(`/oauth/client?${search}`);
};

/**
 * The roles each member of a workspace may be set to, keyed by member id.
 *
 * Per row, not per viewer: which roles are legal for a member is decided by
 * whoever invited *them*, so the caller's own `subRoles` is the right list
 * only for the people the caller invited themselves. The server answers this
 * from the same snapshot its `PATCH` validates against, so the dropdown can
 * never offer a role the save would refuse.
 *
 * `credentials` and the tenant header by hand because this is not in the
 * published SDK yet.
 */
export const getAssignableRoles = async (tenantId: string) =>
  (
    await getJSON<{ results: Record<string, string[]> }>(
      "/tenantMembers/api/roles",
      {
        headers: { "X-TENANT-ID": tenantId },
        credentials: "include",
      },
    )
  ).results;

export const getAppBranding = () => getJSON<TAppBranding>("/auth/branding/");

export const getAuthCapabilities = async () =>
  (await getJSON<{ capabilities: TCapability[] }>("/auth/api/capabilities"))
    .capabilities;
