import { attackMode, setAttackMode } from "@/lib/security/attackMode.ts";

/**
 * Attack mode from the command line (PLAN §31.1), for when the dashboard
 * can't be trusted:
 *
 *   deno task attack-mode on "reason"
 *   deno task attack-mode off
 *   deno task attack-mode status
 */
if (import.meta.main) {
  const [command, ...reason] = Deno.args;
  if (command === "on" || command === "off") {
    const changed = await setAttackMode(command === "on", {
      by: "cli",
      reason: reason.join(" ") || undefined,
    });
    console.log(
      changed
        ? `Attack mode is ${command}.`
        : `Attack mode was already ${command}.`,
    );
  } else if (command === "status") {
    const state = await attackMode();
    console.log(
      state.on
        ? `On since ${state.since?.toISOString()} by ${state.by}${
          state.reason ? `: ${state.reason}` : ""
        }`
        : "Off",
    );
  } else {
    console.error("Usage: deno task attack-mode on [reason] | off | status");
    Deno.exit(2);
  }
  Deno.exit();
}
