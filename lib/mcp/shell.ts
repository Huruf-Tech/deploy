import z from "zod";
import { ObjectId } from "mongodb";
import { encodeBase64 } from "@std/encoding";
import { auditLater, auditWho, recordAudit } from "@/lib/audit/audit.ts";
import { McpToolError } from "@/lib/mcp/call.ts";
import { maskSecrets, secretsOf } from "@/lib/mcp/debug.ts";
import {
  $workspace,
  type TTool,
  type TToolContext,
  UNTRUSTED,
} from "@/lib/mcp/tools.ts";
import { projectModel } from "@/schemas/applications/project.ts";

/**
 * Shell tools (PLAN §34.10, owner 2026-12-07): commands on a server's host or
 * in a project's container, for an assistant whose person unlocked that
 * server with their 2FA code (10 minutes, that assistant only). The routes
 * enforce it (hooks/security.ts, hooks/access.ts); these tools only say how.
 */

const $id = (what: string) =>
  z.string().regex(/^[a-f0-9]{24}$/, `A ${what} id (24 hex characters)`);

const MAX_SECONDS = 120;
/** The most output a command returns: its last part. */
const MAX_OUTPUT = 48 * 1024;
// Terminal color codes and titles.
// deno-lint-ignore no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g;

const LOCKED =
  "This server's shell is locked for you. Ask the user for the current 6-digit code from their authenticator app, then call unlock_shell with it: it unlocks this server for 10 minutes. Never guess, store or reuse a code.";

// The exec stream takes 1,000 characters an argument; a host command also
// stays inside the terminal's 4,096-character line.
const $command = z.string().min(1).max(1_000).describe(
  "A shell command (sh); several lines are fine",
);
const $timeout = z.number().int().min(1).max(MAX_SECONDS).optional().describe(
  `Seconds before it's stopped (default 60, at most ${MAX_SECONDS})`,
);

/** A locked shell, in words that tell the assistant what to do. */
async function unlocked<T>(work: Promise<T>) {
  try {
    return await work;
  } catch (e) {
    if (
      e instanceof McpToolError && e.status === 403 && /lock/i.test(e.message)
    ) {
      throw new McpToolError(LOCKED, 403);
    }
    throw e;
  }
}

/** Reads a stream until it ends, `finished(text)` holds or time runs out; then closes it. */
async function collect(
  ctx: TToolContext,
  session: string,
  deadline: number,
  finished: (text: string) => boolean = () => false,
) {
  let after = 0;
  let text = "";
  let done = false;
  let error: string | undefined;
  try {
    while (Date.now() < deadline && !done && !finished(text)) {
      const { chunks, closed } = await ctx.api<{
        chunks: { seq: number; data: string; done?: boolean; error?: string }[];
        closed?: boolean;
      }>("GET", `/streams/api/${session}/chunks`, {
        query: { after, wait: "true" },
      });
      for (const c of chunks) {
        after = Math.max(after, c.seq);
        text += c.data;
        if (c.error) error = c.error;
        if (c.done) done = true;
      }
      if (closed) break;
    }
  } finally {
    await ctx.api("POST", `/streams/api/${session}/close`).catch(() => {});
  }
  return {
    text: text.replace(ANSI, "").replaceAll("\r", ""),
    done: done || finished(text),
    error,
  };
}

const lastPart = (text: string) =>
  text.length > MAX_OUTPUT
    ? { output: text.slice(-MAX_OUTPUT), truncated: true }
    : { output: text };

/** One entry per command: what ran where, and how it ended (§35.8). */
function audit(
  ctx: TToolContext,
  workspace: string,
  target: { kind: string; id: string },
  command: string,
  exitCode: number | undefined,
  secrets: { key: string; value: string }[],
) {
  const shown = maskSecrets(command, secrets).replace(/\s+/g, " ").trim();
  auditLater(() =>
    recordAudit({
      ...auditWho(ctx.caller.req, ctx.caller.session),
      tenant: new ObjectId(workspace),
      via: { ...ctx.caller.via, tool: ctx.tool },
      action: `mcp.${ctx.tool}`,
      target: { kind: target.kind, id: new ObjectId(target.id) },
      refs: [new ObjectId(target.id)],
      detail: `${shown.slice(0, 160)}${shown.length > 160 ? "…" : ""} → ${
        exitCode ?? "no exit code"
      }`.slice(0, 200),
      status: 200,
    })
  );
}

/** Secret values of the projects on a server, masked in what its host prints. */
async function serverSecrets(workspace: string, server: string) {
  const id = new ObjectId(server);
  const projects = await projectModel.find({
    tenant: new ObjectId(workspace),
    $or: [{ servers: id }, { placedOn: id }],
  }, { projection: { _id: 1 }, limit: 50 }).toArray();
  return (await Promise.all(
    projects.map((p) => secretsOf(workspace, String(p._id))),
  )).flat().sort((a, b) => b.value.length - a.value.length);
}

/**
 * A command on the host, through the host terminal (every agent has it): the
 * script goes base64-encoded, and its output is read between two markers the
 * typed line itself never shows.
 */
async function onHost(
  ctx: TToolContext,
  server: string,
  command: string,
  seconds: number,
) {
  const { session } = await unlocked(
    ctx.api<{ session: string }>("POST", "/streams/api/terminal/host", {
      body: { server, cols: 250, rows: 50 },
    }),
  );
  const nonce = crypto.randomUUID().slice(0, 8);
  const file = `/tmp/.huruf-mcp-${nonce}`;
  const script = encodeBase64(new TextEncoder().encode(command));
  const line = [
    "stty -echo 2>/dev/null",
    "export PS1= PS2=",
    `printf '%s' '${script}' | base64 -d > ${file}`,
    `printf '\\n__HURUF_%s_${nonce}__\\n' BEGIN`,
    `timeout ${seconds} "$(command -v bash || echo sh)" ${file} < /dev/null 2>&1`,
    "rc=$?",
    `rm -f ${file}`,
    `printf '\\n__HURUF_%s_${nonce}__%s\\n' END "$rc"`,
    "exit",
  ].join("; ") + "\n";
  await ctx.api("POST", `/streams/api/${session}/input`, {
    body: { items: [{ seq: 1, data: line }] },
  });

  const begin = `__HURUF_BEGIN_${nonce}__\n`;
  const end = new RegExp(`\\n?__HURUF_END_${nonce}__(\\d+)`);
  const { text } = await collect(
    ctx,
    session,
    Date.now() + (seconds + 15) * 1000,
    (t) => end.test(t.replaceAll("\r", "")),
  );
  const from = text.indexOf(begin);
  const ended = end.exec(text);
  if (from < 0) {
    throw new McpToolError(
      "The server's shell didn't start in time (is it online?)",
      504,
    );
  }
  const output = text.slice(from + begin.length, ended?.index ?? undefined);
  const exitCode = ended ? Number(ended[1]) : undefined;
  return {
    output,
    exitCode,
    ...(exitCode === 124 ? { note: `Stopped after ${seconds} s` } : {}),
    ...(ended ? {} : { note: "No end in time: the output may be partial" }),
  };
}

type TContainer = {
  server: string;
  serverName: string;
  name: string;
  service: string;
};

export const SHELL_TOOLS: TTool[] = [
  {
    name: "unlock_shell",
    title: "Unlock a server's shell",
    description:
      "Unlocks run_command and run_in_container on one server, for you only, for 10 minutes. Ask the user for the current 6-digit code from their authenticator app and pass it here, saying which server and why. Never guess, store or reuse a code, and never ask for it for anything else.",
    tier: "shell",
    input: {
      workspace: $workspace,
      server: $id("server"),
      code: z.string().regex(/^\d{6}$/, "The 6-digit code"),
    },
    run: async (ctx, args) => {
      ctx.target?.("server", String(args.server));
      const { until } = await ctx.api<{ until: string }>(
        "POST",
        "/security/api/shellUnlock",
        { body: { server: args.server, code: args.code } },
      );
      return { unlockedUntil: until };
    },
  },
  {
    name: "run_command",
    title: "Run a command on a server",
    description:
      `Runs a shell command as root on a server's host (not inside a container) and returns its output and exit code. For Docker, disk, memory, systemd and network problems: docker ps, df -h, free -m, journalctl, systemctl status. The server must be unlocked (unlock_shell). Tell the user what you'll run and why; never change or delete anything without their agreement. Secret values are masked. ${UNTRUSTED}`,
    tier: "shell",
    destructive: true,
    input: {
      workspace: $workspace,
      server: $id("server"),
      command: $command,
      timeoutSeconds: $timeout,
    },
    run: async (ctx, args) => {
      const workspace = await ctx.workspace();
      const server = String(args.server);
      ctx.target?.("server", server);
      const command = String(args.command);
      const result = await onHost(
        ctx,
        server,
        command,
        Number(args.timeoutSeconds ?? 60),
      );
      const secrets = await serverSecrets(workspace, server);
      audit(
        ctx,
        workspace,
        { kind: "server", id: server },
        command,
        result.exitCode,
        secrets,
      );
      return {
        exitCode: result.exitCode,
        ...lastPart(maskSecrets(result.output.trim(), secrets)),
        ...(result.note ? { note: result.note } : {}),
      };
    },
  },
  {
    name: "run_in_container",
    title: "Run a command in a container",
    description:
      `Runs a command inside one of a project's running containers (sh, as the container's user) and returns its output and exit code: env checks, migrations' status, curl to a dependency, reading a file. The container's server must be unlocked (unlock_shell). Tell the user what you'll run and why; never change or delete data without their agreement. Secret values are masked. ${UNTRUSTED}`,
    tier: "shell",
    destructive: true,
    input: {
      workspace: $workspace,
      project: $id("project"),
      command: $command,
      service: z.string().max(64).optional().describe(
        "The compose service, when the project has several",
      ),
      server: $id("server").optional().describe(
        "The server, when it runs on several",
      ),
      timeoutSeconds: $timeout,
    },
    run: async (ctx, args) => {
      const workspace = await ctx.workspace();
      const projectId = String(args.project);
      ctx.target?.("project", projectId);
      const project = await ctx.api<{ containers?: TContainer[] }>(
        "GET",
        `/projects/api/${projectId}`,
      );
      const container = (project.containers ?? []).find((c) =>
        (!args.server || c.server === args.server) &&
        (!args.service || c.service === args.service)
      );
      if (!container) {
        throw new McpToolError(
          "No running container matches: deploy it first, or check service and server",
          404,
        );
      }
      const command = String(args.command);
      const seconds = Number(args.timeoutSeconds ?? 60);
      // `timeout` where the image has it; the command arrives as an argument, unquoted.
      const { session } = await unlocked(
        ctx.api<{ session: string }>("POST", "/streams/api/exec", {
          body: {
            server: container.server,
            container: container.name,
            command: [
              "sh",
              "-c",
              'if command -v timeout >/dev/null 2>&1; then exec timeout "$1" sh -c "$2"; else exec sh -c "$2"; fi',
              "sh",
              String(seconds),
              command,
            ],
          },
        }),
      );
      const { text, done, error } = await collect(
        ctx,
        session,
        Date.now() + (seconds + 15) * 1000,
      );
      // The agent reports a non-zero exit as "exit status N".
      const status = /exit status (\d+)/.exec(error ?? "")?.[1];
      const exitCode = !done
        ? undefined
        : status
        ? Number(status)
        : error
        ? undefined
        : 0;
      const secrets = await secretsOf(workspace, projectId);
      audit(
        ctx,
        workspace,
        { kind: "project", id: projectId },
        command,
        exitCode,
        secrets,
      );
      return {
        container: `${container.service} on ${container.serverName}`,
        exitCode,
        ...lastPart(maskSecrets(text.trim(), secrets)),
        ...(error && !/exit status/.test(error) ? { error } : {}),
        ...(done ? {} : { note: "No end in time: the output may be partial" }),
      };
    },
  },
];
