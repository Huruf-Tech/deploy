import server from "./serve.base.ts";
import { installHurufEmails } from "@/lib/emails/brand.ts";

// thunder-core's account emails and our own notices, in Huruf Deploy's design.
installHurufEmails();

export default {
  fetch(req) {
    return server(req);
  },
} satisfies Deno.ServeDefaultExport;
