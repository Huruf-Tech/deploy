import z from "zod";
import { Router } from "@/core/http/router.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { Response } from "@/core/http/response.ts";
import { challengeAnswer } from "@/lib/domains/acme.ts";
import {
  INGRESS_TOKEN_HEADER,
  isIngressToken,
  syncCertificates,
  traefikConfig,
  traefikPoll,
} from "@/lib/domains/ingress.ts";
import { frpDecision, syncFrps } from "@/lib/domains/tunnels.ts";
import {
  openTunnel,
  tunnelEnded,
  tunnelHeartbeat,
} from "@/lib/tunnels/tunnels.ts";

/**
 * What the ingress (Traefik) calls (PLAN §14). Open to guests: Let's Encrypt
 * fetches challenges anonymously, rewritten here from
 * `/.well-known/acme-challenge/*` on port 80; Traefik's config poll carries
 * the ingress token; frps' plugin calls only get decisions on tunnel tokens.
 */
export default new Router("/api", function ingress(router) {
  router.get("/acme-challenge/:token", function acmeChallenge() {
    const $params = z.object({ token: z.string().regex(/^[\w-]{1,128}$/) });
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { token } = $params.parse(paramsAsJson(req));
        const answer = await challengeAnswer(token);
        if (!answer) throw Response.notFound("Unknown challenge");
        return Response.ok(answer, {
          headers: { "content-type": "text/plain" },
        });
      },
    };
  });

  // Traefik's HTTP provider, from this instance's own Traefik.
  router.get("/traefik", function traefik() {
    return {
      shape: () => ({ return: z.record(z.string(), z.unknown()) }),
      handler: async (req) => {
        if (!await isIngressToken(req.headers.get(INGRESS_TOKEN_HEADER))) {
          throw Response.unauthorized("Invalid ingress token");
        }
        await Promise.all([syncCertificates(), syncFrps()]);
        traefikPoll.at = Date.now();
        return Response.json(await traefikConfig());
      },
    };
  });

  // The SSH tunnel gateway (PLAN §38), with the ingress token like Traefik.
  const gateway = async (req: Request) => {
    if (!await isIngressToken(req.headers.get(INGRESS_TOKEN_HEADER))) {
      throw Response.unauthorized("Invalid ingress token");
    }
  };
  const $traffic = z.object({
    id: z.string().max(24),
    bytesIn: z.number().min(0),
    bytesOut: z.number().min(0),
  });

  // Before a tunnel opens: who it is (a code or a key) and whether they may.
  router.post("/tunnels/open", function openTunnelGateway() {
    const $body = z.object({
      code: z.string().max(40).optional(),
      key: z.string().max(120).optional(),
      name: z.string().max(64).optional(),
      port: z.number().int().min(1).max(65_535),
      remote: z.string().max(64).optional(),
    });
    const $return = z.object({
      id: z.string(),
      url: z.string(),
      protected: z.boolean().optional(),
      localPort: z.number().optional().describe(
        "The app's port on the member's computer, when known",
      ),
    });
    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        await gateway(req);
        return Response.json(
          await openTunnel($body.parse(await bodyAsJson(req))),
        );
      },
    };
  });

  // Every 10 s: the tunnels it holds; the answer says which to close.
  router.post("/tunnels/heartbeat", function tunnelGatewayHeartbeat() {
    const $body = z.object({
      tunnels: z.array($traffic).max(5_000),
      hostKey: z.string().max(120).optional(),
    });
    return {
      shape: () => ({
        body: $body,
        return: z.object({ close: z.array(z.string()) }),
      }),
      handler: async (req) => {
        await gateway(req);
        const { tunnels, hostKey } = $body.parse(await bodyAsJson(req));
        return Response.json(await tunnelHeartbeat(tunnels, hostKey));
      },
    };
  });

  // A member's connection ended.
  router.post("/tunnels/ended", function tunnelGatewayEnded() {
    return {
      shape: () => ({ body: $traffic }),
      handler: async (req) => {
        await gateway(req);
        await tunnelEnded($traffic.parse(await bodyAsJson(req)));
        return Response.json({ ok: true });
      },
    };
  });

  // frps' server plugin, from this instance's own frps: approve tunnels.
  router.post("/frp", function frp() {
    const $body = z.object({
      op: z.string().optional(),
      content: z.record(z.string(), z.unknown()).optional(),
    });
    return {
      shape: () => ({ body: $body, return: z.record(z.string(), z.unknown()) }),
      handler: async (req) =>
        Response.json(await frpDecision($body.parse(await bodyAsJson(req)))),
    };
  });
}).group("Ingress");
