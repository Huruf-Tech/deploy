import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"

import { IconRefresh } from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { CopyText } from "@/components/console/copy-text"
import { useStream, type TStreamChunk } from "@/hooks/use-stream"
import { withStepUp } from "@/lib/step-up"

const SEND_EVERY_MS = 50
// Echo latency is dominated by this read and the agent's terminal poll (150 ms).
const READ_EVERY_MS = 120

type TInput = { seq: number; data?: string; cols?: number; rows?: number }

/**
 * What "Copy output" takes: the selection when there is one, else the whole
 * scrollback as plain text (wrapped lines joined, trailing blank lines cut).
 */
function terminalText(terminal: Terminal) {
  if (terminal.hasSelection()) return terminal.getSelection()
  const buffer = terminal.buffer.active
  const lines: string[] = []
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i)
    if (!line) continue
    const text = line.translateToString(true)
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text
    else lines.push(text)
  }
  return lines.join("\n").trimEnd()
}

/** The API accepts 10-1000 columns and 5-500 rows. */
const usableSize = (terminal: Terminal) => ({
  cols: Math.min(1_000, Math.max(10, terminal.cols)),
  rows: Math.min(500, Math.max(5, terminal.rows)),
})

/**
 * A terminal that can be reconnected: a session that ended (closed by the
 * server, the shell exited, the browser froze the tab) opens a new shell in
 * place, with the same size.
 */
export function TerminalView(props: {
  server: string
  container: string | null
}) {
  const [attempt, setAttempt] = React.useState(0)
  return (
    <TerminalSession
      key={attempt}
      {...props}
      onReconnect={() => setAttempt((n) => n + 1)}
    />
  )
}

/**
 * An interactive shell over polling (PLAN §3.6): keystrokes are batched every
 * 50 ms; output is read every 300 ms while the server polls at terminal pace,
 * and on while the tab is hidden so the shell isn't closed as idle.
 * Nothing typed or printed is stored beyond ~2 minutes.
 */
function TerminalSession({
  server,
  container,
  onReconnect,
}: {
  server: string
  container: string | null
  onReconnect: () => void
}) {
  const { t } = useTranslation()
  const host = React.useRef<HTMLDivElement>(null)
  const term = React.useRef<Terminal | null>(null)
  const session = React.useRef<string | null>(null)
  const pending = React.useRef<TInput[]>([])
  const seq = React.useRef(0)
  const [lineMode, setLineMode] = React.useState(false)
  const [line, setLine] = React.useState("")

  const queue = React.useCallback((input: Omit<TInput, "seq">) => {
    seq.current += 1
    pending.current.push({ seq: seq.current, ...input })
  }, [])

  // The terminal and its size are set up once; the stream starts from its size.
  const size = React.useRef({ cols: 80, rows: 24 })
  React.useLayoutEffect(() => {
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: 13,
      theme: { background: "#0b0b0c", foreground: "#e6e6e6" },
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(host.current!)
    fit.fit()
    size.current = usableSize(terminal)
    term.current = terminal

    const typing = terminal.onData((data) => queue({ data }))
    // Ctrl+Shift+C copies the selection, as in desktop terminals (Ctrl+C
    // stays the shell's interrupt); Cmd+C works on a Mac as usual.
    terminal.attachCustomKeyEventHandler((e) => {
      const copy =
        e.type === "keydown" &&
        e.ctrlKey &&
        e.shiftKey &&
        e.key.toLowerCase() === "c"
      if (copy && terminal.hasSelection()) {
        navigator.clipboard.writeText(terminal.getSelection()).catch(() => {})
        return false
      }
      return true
    })
    const observer = new ResizeObserver(() => {
      fit.fit()
      // While the sheet animates in, the measured size can be tiny: skip those.
      const next = usableSize(terminal)
      if (next.cols !== size.current.cols || next.rows !== size.current.rows) {
        size.current = next
        queue(next)
      }
    })
    observer.observe(host.current!)
    terminal.focus()

    return () => {
      typing.dispose()
      observer.disconnect()
      terminal.dispose()
    }
  }, [queue])

  const open = React.useCallback(async () => {
    const body = { server, ...size.current }
    // Shells need a fresh 2FA code (PLAN §31.3).
    const { session: id } = await withStepUp(() =>
      container
        ? ThunderSDK.streams.openTerminal({ body: { ...body, container } })
        : ThunderSDK.streams.openHostTerminal({ body })
    )
    session.current = id
    return id
  }, [server, container])

  const onChunk = React.useCallback((chunk: TStreamChunk) => {
    if (chunk.data) term.current?.write(chunk.data)
  }, [])

  const { status, error } = useStream(open, onChunk, READ_EVERY_MS, false, true)

  // Batch keystrokes: one request per 50 ms at most, in order.
  React.useEffect(() => {
    let sending = false
    const timer = setInterval(() => {
      const id = session.current
      if (!id || sending || pending.current.length === 0) return
      const items = pending.current.splice(0, 64)
      sending = true
      ThunderSDK.streams
        .input({ params: { id }, body: { items } })
        .catch((e: unknown) => {
          // Retry network and server errors (seq dedupes); a rejected batch
          // would otherwise block every later keystroke forever.
          const status = (e as { response?: { status?: number } }).response
            ?.status
          if (!status || status >= 500) pending.current.unshift(...items)
        })
        .finally(() => {
          sending = false
        })
    }, SEND_EVERY_MS)
    return () => clearInterval(timer)
  }, [])

  const submitLine = (event: React.FormEvent) => {
    event.preventDefault()
    queue({ data: line + "\r" })
    setLine("")
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div
        dir="ltr"
        className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-[#0b0b0c] p-2"
      >
        <div ref={host} className="h-full w-full" />
        {(status === "done" || status === "error") && (
          <div
            role="status"
            className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-black/70 px-3 py-2 text-xs text-white"
          >
            <span className="min-w-0">
              {status === "error" ? error : t("Session ended.")}
            </span>
            <Button
              size="xs"
              variant="secondary"
              className="shrink-0"
              onClick={onReconnect}
              autoFocus
            >
              <IconRefresh aria-hidden /> {t("Reconnect")}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Switch
            id="line-mode"
            checked={lineMode}
            onCheckedChange={setLineMode}
          />
          <Label htmlFor="line-mode" className="text-xs">
            {t(
              "Line mode: type here, send with Enter (instant, screen-reader friendly)"
            )}
          </Label>
          <CopyText
            className="ms-auto"
            label={t("Copy output")}
            text={() => (term.current ? terminalText(term.current) : "")}
          />
        </div>
        {lineMode && (
          <form onSubmit={submitLine}>
            <Input
              value={line}
              onChange={(e) => setLine(e.target.value)}
              className="font-mono"
              placeholder={t("Command")}
              aria-label={t("Command")}
              autoFocus
            />
          </form>
        )}
      </div>
    </div>
  )
}

export default function TerminalSheet({
  server,
  container,
  open,
  onOpenChange,
}: {
  server: string
  container: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Same data-[side] variant as the base classes, so these override its max-w-sm. */}
      <SheetContent className="flex flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
        <SheetHeader>
          <SheetTitle className="font-mono">
            {container ?? t("Host shell")}
          </SheetTitle>
          <SheetDescription>
            {container
              ? t("A shell inside the container.")
              : t("A root shell on the server. Use with care.")}{" "}
            {t("Nothing you type or see is stored.")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
          {open && (
            <TerminalView
              key={container ?? "host"}
              server={server}
              container={container}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
