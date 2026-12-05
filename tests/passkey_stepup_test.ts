import { assert, assertEquals } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";

// A passkey instead of a code for fresh 2FA (PLAN §31.3): the refusal says
// the user has one, a challenge is issued for their passkeys only, and an
// answer that doesn't verify counts for nothing.

Deno.test({
  name: "step-up: a passkey stands in for the code",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const s = await testSession("passkey-step-up");
    const db = mongodb.db();
    const credentialID = "dGVzdC1jcmVkZW50aWFs";

    try {
      await t.step("without a passkey: options are refused", async () => {
        const res = await s.call(
          "POST",
          "/security/api/stepUp/passkey/options",
        );
        assertEquals(res.status, 400);
        // A cloud change says how to confirm.
        const refused = await s.call("POST", "/clouds/api", {
          name: "x",
          provider: "aws",
          auth: { mode: "role" },
        });
        assertEquals(refused.json.code, "STEP_UP_REQUIRED");
        assertEquals(refused.json.passkey, false);
      });

      await t.step("with one: a challenge for it alone", async () => {
        await db.collection("passkeys").insertOne({
          _id: new ObjectId(),
          userId: s.user,
          credentialID,
          publicKey: "AAAA",
          counter: 0,
          transports: "internal,hybrid",
        });
        const refused = await s.call("POST", "/clouds/api", {
          name: "x",
          provider: "aws",
          auth: { mode: "role" },
        });
        assertEquals(refused.json.passkey, true);

        const res = await s.call(
          "POST",
          "/security/api/stepUp/passkey/options",
        );
        assertEquals(res.status, 200, JSON.stringify(res.json));
        assert(res.json.challenge);
        assertEquals(res.json.userVerification, "required");
        assertEquals(
          res.json.allowCredentials.map((c: { id: string }) => c.id),
          [
            credentialID,
          ],
        );
      });

      await t.step(
        "an answer that doesn't verify counts for nothing",
        async () => {
          const res = await s.call("POST", "/security/api/stepUp/passkey", {
            response: {
              id: credentialID,
              rawId: credentialID,
              type: "public-key",
              response: {
                clientDataJSON: "e30",
                authenticatorData: "AAAA",
                signature: "AAAA",
              },
              clientExtensionResults: {},
            },
          });
          assertEquals(res.status, 400);
          // The challenge was used up.
          const again = await s.call("POST", "/security/api/stepUp/passkey", {
            response: { id: credentialID },
          });
          assertEquals(again.status, 400);
          const sessions = await db.collection("sessions").distinct("_id", {
            userId: s.user,
          });
          assertEquals(
            await db.collection("stepUps").countDocuments({
              _id: { $in: sessions },
            }),
            0,
          );
        },
      );
    } finally {
      await db.collection("passkeys").deleteMany({ userId: s.user });
      await s.cleanup();
    }
  },
});
