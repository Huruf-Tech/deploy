import { assertEquals } from "@std/assert";
import { $projectUpdate } from "@/schemas/applications/project.ts";

Deno.test("project update: a partial runtime patch keeps the other fields", () => {
  const patch = $projectUpdate.partial().parse({
    runtime: { cpuReserve: 0.2 },
  });
  assertEquals(patch.runtime, { cpuReserve: 0.2 });
});
