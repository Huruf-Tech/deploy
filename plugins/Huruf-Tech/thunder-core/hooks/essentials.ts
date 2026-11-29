import { THook } from "@/core/http/hooks.ts";
import { Env } from "@/core/utils/env.ts";
import { envModel } from "@/schemas/env.ts";

/** Request headers thunder-core itself reads. */
export const DEFAULT_ALLOWED_HEADERS = [
  "Content-Type",
  "Authorization",
  "X-TENANT-ID",
  "X-API-KEY",
  "X-PAYLOAD-SIGNATURE",
];

/**
 * Extra request headers a browser may send, from `CORS_ALLOWED_HEADERS`
 * (comma separated), merged with the defaults above. A project with its own
 * header - `X-Acme-Access-Token`, say - needs it listed here or the browser
 * blocks the request, which otherwise forces the value into the request body.
 *
 * Read synchronously, so `.env` only: a preflight is answered in `pre` before
 * this hook installs the database env fallback, and a value that applied to
 * responses but not to the OPTIONS answer would be worse than useless, since
 * the OPTIONS answer is the one the browser enforces.
 */
const allowedHeaders = [
  ...new Set([
    ...DEFAULT_ALLOWED_HEADERS,
    ...Env.listSync("CORS_ALLOWED_HEADERS", true),
  ]),
].join(", ");

export const corsHeaders = {
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": allowedHeaders,
  "Access-Control-Allow-Credentials": "true",
};

export default {
  priority: Infinity,
  pre: ({ req }) => {
    // Handle preflight
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders,
          "Access-Control-Allow-Origin": req.headers.get("Origin") || "*",
        },
      });
    }

    // Following function override will resolve undefined env variables from database.
    Env.onGetFailed = async (key: string) => {
      const env = await envModel.findOne({ key });

      return env?.value;
    };
  },
  post: ({ req, res }) => {
    // Append CORS headers to the response
    for (
      const [key, value] of Object.entries({
        ...corsHeaders,
        "Access-Control-Allow-Origin": req.headers.get("Origin") || "*",
      })
    ) {
      res.headers.set(key, value);
    }
  },
} satisfies THook;
