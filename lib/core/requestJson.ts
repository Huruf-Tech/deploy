import { withCachedOnRequest } from "@/plugins/Huruf-Tech/thunder-core/utils/withCachedOnRequest.ts";

/**
 * The request's JSON body, parsed once per request from a clone (the handler
 * still reads the original). Shared by the access and audit hooks; anything
 * that isn't a JSON object reads as `{}`.
 */
export const requestJson = (req: Request) =>
  withCachedOnRequest(
    req,
    "requestJson",
    async (): Promise<Record<string, unknown>> => {
      if (!req.body || req.bodyUsed) return {};
      try {
        const text = await req.clone().text();
        const json = text ? JSON.parse(text) : {};
        return json && typeof json === "object" && !Array.isArray(json)
          ? json
          : {};
      } catch {
        return {};
      }
    },
  );
