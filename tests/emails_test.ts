import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import {
  Mailer,
  type TMailData,
} from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { installHurufEmails, renderTemplate } from "@/lib/emails/brand.ts";

// Branded emails (lib/emails/brand.ts): thunder-core's templates in our
// words and design, our own notices laid out with their words unchanged.

const URL_ = "https://deploy.test/auth/verify?token=a.b.c&x=1";

Deno.test("emails: every thunder-core template is branded, with its link", async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["emailVerificationRequest", { url: URL_ }],
    ["resetPasswordRequest", { url: URL_ }],
    ["magicLinkAuth", { url: URL_ }],
    ["tenantInvite", {
      url: `https://deploy.test/auth/invite/${new ObjectId()}`,
    }],
    ["accountDeletionRequested", { url: URL_, scheduled: "2026-12-18" }],
    ["emailChangeRequested", { newEmail: "new@deploy.test" }],
  ];
  for (const [template, data] of cases) {
    const email = await renderTemplate(template, {
      to: "a@deploy.test",
      ...data,
    });
    assert(email, template);
    assert(!/[{}]/.test(email.subject), `${template}: subject filled`);
    assertStringIncludes(email.html, "/app/logo-light.png");
    assertStringIncludes(email.html, "Huruf Deploy");
    assert(!/\{\w+\}/.test(email.html), `${template}: nothing unfilled`);
    assert(email.text.length > 60, `${template}: text part`);
    if (data.url) {
      assertStringIncludes(
        email.html,
        String(data.url).replaceAll("&", "&#38;"),
      );
      assertStringIncludes(email.text, String(data.url));
    }
  }

  const deletion = await renderTemplate("accountDeletionRequested", {
    to: "a@deploy.test",
    scheduled: "2026-12-18",
  });
  assertStringIncludes(deletion!.html, "December 18, 2026");
  assert(
    !deletion!.html.includes("Keep my account"),
    "no button without a link",
  );
  assertEquals(
    await renderTemplate("somethingElse", { to: "a@deploy.test" }),
    null,
  );
});

Deno.test("emails: an invite names the workspace and who sent it", async () => {
  const db = mongodb.db();
  const tenant = new ObjectId(), user = new ObjectId(), invite = new ObjectId();
  await db.collection("tenants").insertOne({ _id: tenant, name: "Acme <Ops>" });
  await db.collection("users").insertOne({
    _id: user,
    name: "Sara",
    email: `${user}@deploy.test`,
  });
  await db.collection("tenantInvites").insertOne({
    _id: invite,
    tenant,
    createdBy: user,
  });
  try {
    const email = await renderTemplate("tenantInvite", {
      to: "b@deploy.test",
      url: `https://deploy.test/auth/invite/${invite}`,
    });
    assertEquals(
      email!.subject,
      "You're invited to Acme <Ops> on Huruf Deploy",
    );
    assertStringIncludes(
      email!.html,
      "Sara invited you to the Acme &#60;Ops&#62; workspace",
    );
  } finally {
    await db.collection("tenants").deleteOne({ _id: tenant });
    await db.collection("users").deleteOne({ _id: user });
    await db.collection("tenantInvites").deleteOne({ _id: invite });
  }
});

Deno.test("emails: Mailer.send brands templates and plain notices, passes the rest", async () => {
  installHurufEmails();
  const sent: TMailData[] = [];
  Mailer.onSendMail = (mail) => void sent.push(mail);
  try {
    await Mailer.send({
      template: "magicLinkAuth",
      to: "a@deploy.test",
      subject: "Magic link auth",
      html: "<a>x</a>",
      url: URL_,
    });
    await Mailer.send({
      to: "a@deploy.test",
      subject: "Cloud: started",
      text: "Server 1 started.\n\nSee https://deploy.test/app/x.",
    });
    await Mailer.send({
      to: "a@deploy.test",
      subject: "Own HTML",
      html: "<p>mine</p>",
    });

    assertEquals(sent[0].subject, "Your Huruf Deploy sign-in link");
    assertStringIncludes(sent[0].html!, "Sign in to Huruf Deploy");

    assertEquals(sent[1].subject, "Cloud: started");
    assertStringIncludes(sent[1].html!, `<a href="https://deploy.test/app/x"`);
    assertStringIncludes(sent[1].text!, "Server 1 started.");

    assertEquals(sent[2].html, "<p>mine</p>");
  } finally {
    Mailer.onSendMail = undefined;
  }
});
