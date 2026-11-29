// deno-lint-ignore-file no-explicit-any
import { Env } from "@/core/utils/env.ts";

/**
 * Lets better-auth see a session when the caller authenticated with an OAuth
 * bearer token instead of a cookie.
 *
 * better-auth reads its own signed cookie, so `auth.api.*` called with
 * `{ headers: req.headers }` returned `null` for every bearer-authenticated
 * request — silently, which is the dangerous part: a host project's handler
 * concludes nobody is logged in. thunder-core accepts three kinds of
 * credential; better-auth understands one.
 *
 * The bridge swaps in `Authorization: Bearer <better-auth session token>`,
 * which better-auth's own `bearer()` plugin signs, verifies and converts into
 * the session cookie internally. We replicate none of its cookie format, so an
 * upgrade carries us along — `tests/authBridge.integration_test.ts` is the
 * canary if it ever stops.
 *
 * Cost: nothing until something actually calls `auth.api.*`. The token is put
 * here by `withAuthSession`, which has already loaded the session row to find
 * the user, so bridging adds no query — just one HMAC inside better-auth.
 *
 * Not applied to API keys: there is no better-auth session behind one, so
 * bridging would mean *creating* a session on the request path.
 */

/**
 * Session token for a request, keyed by its `Headers`.
 *
 * `req.headers` is one stable object per request, and it is also the thing
 * handlers pass to `auth.api.*` — so it is the only handle shared by the code
 * that resolves a session and the code that needs one.
 */
const sessionTokens = new WeakMap<Headers, string>();

/** Headers already bridged, so repeated calls in one request convert once. */
const bridged = new WeakMap<Headers, Headers>();

/**
 * Records the better-auth session token behind a bearer-authenticated request.
 * Called by `withAuthSession`; nothing else should need to.
 */
export const rememberSessionToken = (headers: Headers, token: string) => {
  sessionTokens.set(headers, token);
};

/** Off with `AUTH_HEADER_BRIDGE=false`; on otherwise. */
const isEnabled = () => Env.getSync("AUTH_HEADER_BRIDGE", true) !== "false";

/**
 * The headers better-auth should be given for this request.
 *
 * Returns the originals untouched unless a session token was remembered for
 * them, which only happens for a bearer-authenticated request. A cookie
 * request already carries what better-auth wants.
 */
export const bridgeHeaders = (headers: Headers) => {
  if (!isEnabled()) return headers;

  const token = sessionTokens.get(headers);

  if (!token) return headers;

  const cached = bridged.get(headers);

  if (cached) return cached;

  // `req.headers` is immutable, so this has to be a copy. The OAuth token in
  // `Authorization` is replaced by the session token: better-auth cannot read
  // the former, and the bearer plugin expects the latter.
  const next = new Headers(headers);

  next.set("authorization", `Bearer ${token}`);

  bridged.set(headers, next);

  return next;
};

/**
 * Wraps better-auth's `api` so every method substitutes bridged headers.
 *
 * A `Proxy` rather than a list of methods on purpose: nothing here names a
 * better-auth endpoint, so methods added, renamed or removed by an upgrade
 * need no change. The one assumption is that server-side calls take
 * `{ headers }` — and a method that did not would simply pass through
 * unbridged, which is the behaviour before this existed.
 */
export const bridgeAuthApi = <T extends object>(api: T): T =>
  new Proxy(api, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);

      if (typeof value !== "function") return value;

      return (...args: any[]) => {
        const [options, ...rest] = args;

        const headers = options?.headers;

        if (!(headers instanceof Headers)) {
          return value.apply(target, args);
        }

        const next = bridgeHeaders(headers);

        if (next === headers) return value.apply(target, args);

        return value.apply(target, [{ ...options, headers: next }, ...rest]);
      };
    },
  });
