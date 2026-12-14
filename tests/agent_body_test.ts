import { assertEquals } from "@std/assert";
import handler from "@/serve.base.ts";
import { MAX_AGENT_BODY } from "@/lib/agents/agentAuth.ts";
import { createState, SimAgent } from "@/tools/agent-sim/agent.ts";
import { joinAsPartition } from "./_partition.ts";
import { testSession } from "./_session.ts";

// An agent's events: a real batch is taken whatever its size (a refused one
// is sent again forever and blocks every later event); a body past the
// protocol's limit is refused before it's read.

Deno.test({
  name: "agent body: real batches in, oversized ones refused unread",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const session = await testSession("agentbody");
    const { tenant, tenantId, user } = session;
    const agent = new SimAgent(await createState("agentbody-a"), {
      baseUrl: "http://localhost",
      tenant,
      send: (req) => Promise.resolve(handler(req)),
    });
    try {
      await joinAsPartition(agent, tenantId, user);

      // A day of metrics history at once (~350 KB): over the old 256 KB.
      const chunk = `[${Array(200).fill('{"t":1,"cpu":0.1}').join(",")}]`;
      const sent = await agent.sendEvents(
        Array.from({ length: 64 }, (_, i) => ({
          id: `s-history-${i + 1}`,
          type: "stream.chunk" as const,
          data: { session: "history", seq: i + 1, data: chunk.repeat(2) },
        })),
      );
      assertEquals(sent.status, 200, JSON.stringify(sent.json));

      const huge = await handler(
        new Request("http://localhost/agents/api/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "content-length": String(MAX_AGENT_BODY + 1),
            "x-agent-key": "x",
            "x-agent-timestamp": String(Date.now()),
            "x-agent-signature": "x",
          },
          body: "{}",
        }),
      );
      assertEquals(huge.status, 400);
      await huge.body?.cancel();
    } finally {
      await session.cleanup();
    }
  },
});
