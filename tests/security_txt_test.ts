import { assert, assertEquals, assertMatch } from "@std/assert";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import "./_session.ts";
import handler from "@/serve.base.ts";
import { Env } from "@/core/utils/env.ts";

Deno.test("security.txt: served from SECURITY_CONTACT, never stale", async () => {
  const config = Env.getAll() as Record<string, string>;
  const previous = config.SECURITY_CONTACT;
  const get = () =>
    handler(new Request("http://localhost/.well-known/security.txt"));
  try {
    delete config.SECURITY_CONTACT;
    const missing = await get();
    await missing.body?.cancel();
    assertEquals(missing.status, 404, "no contact, no file");

    config.SECURITY_CONTACT = "security@example.com";
    const res = await get();
    assertEquals(res.status, 200);
    assert(res.headers.get("content-type")?.startsWith("text/plain"));
    const text = await res.text();
    assertMatch(text, /^Contact: mailto:security@example\.com$/m);
    const expires = new Date(text.match(/^Expires: (.+)$/m)![1]);
    assert(expires.getTime() > Date.now() + 150 * 86_400_000);
    assertMatch(text, /^Canonical: .+\/\.well-known\/security\.txt$/m);
  } finally {
    if (previous === undefined) delete config.SECURITY_CONTACT;
    else config.SECURITY_CONTACT = previous;
  }
});
