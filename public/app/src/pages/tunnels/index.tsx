import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"
import {
  IconAlertTriangle,
  IconInfoCircle,
  IconKey,
  IconLock,
  IconPlus,
  IconWorldShare,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Panel } from "@/components/console/panel"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { EmptyState } from "@/components/console/empty-state"
import { CodeBlock } from "@/components/console/code-block"
import { StatusBadge } from "@/components/console/status"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { usePolling } from "@/hooks/use-polling"
import { ago, bytes } from "@/lib/format"
import { errorMessage } from "@/lib/utils"

type TInfo = Awaited<ReturnType<typeof ThunderSDK.tunnels.info>>
type TTunnel = Awaited<ReturnType<typeof ThunderSDK.tunnels.list>>[number]
type TKey = Awaited<ReturnType<typeof ThunderSDK.tunnels.listKeys>>[number]
type TMade = Awaited<ReturnType<typeof ThunderSDK.tunnels.createTunnelCode>>
type TLogin = { username: string; password: string }

/**
 * Tunnels (PLAN §38): a public HTTPS address for a port on your own
 * computer, opened by pasting one SSH command. The owner sees everyone's.
 */
export default function Tunnels() {
  const { t } = useTranslation()
  const [info, setInfo] = React.useState<TInfo>()
  const [rows, setRows] = React.useState<TTunnel[]>()
  const [creating, setCreating] = React.useState(false)
  const [closing, setClosing] = React.useState<TTunnel>()
  const [login, setLogin] = React.useState<{ url: string } & TLogin>()
  const [protecting, setProtecting] = React.useState<TTunnel>()

  const load = React.useCallback(() => {
    ThunderSDK.tunnels.list().then(setRows).catch(() => setRows([]))
  }, [])
  React.useEffect(() => {
    ThunderSDK.tunnels.info().then(setInfo).catch(() => {})
    load()
  }, [load])
  usePolling(load, 5_000)

  const close = async (tunnel: TTunnel) => {
    try {
      await ThunderSDK.tunnels.closeTunnelHandler({ params: { id: tunnel._id } })
      toast.success(t("Closing: it goes offline within 10 seconds"))
      load()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not close it"))
    }
  }
  const password = async (tunnel: TTunnel, on: boolean, chosen?: string) => {
    try {
      const res = await ThunderSDK.tunnels.setTunnelPasswordHandler({
        params: { id: tunnel._id },
        body: { on, ...(chosen ? { password: chosen } : {}) },
      })
      if (res.login) setLogin({ url: tunnel.url, ...res.login })
      else toast.success(t("Anyone with the link can open it now"))
      load()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not change it"))
    }
  }

  const columns: TColumn<TTunnel>[] = [
    {
      id: "url",
      header: t("Address"),
      sortValue: (r) => r.name,
      cell: (r) =>
        r.status === "open" ? (
          <a
            href={r.url}
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="font-mono text-xs underline-offset-2 hover:underline"
          >
            {r.url.replace("https://", "")}
          </a>
        ) : (
          <span dir="ltr" className="font-mono text-xs text-muted-foreground">
            {r.url.replace("https://", "")}
          </span>
        ),
    },
    {
      id: "status",
      header: t("Status"),
      cell: (r) =>
        r.status === "open" ? (
          <StatusBadge tone="success" label={t("Open")} />
        ) : (
          <span className="text-xs text-muted-foreground">
            {t("Closed {{when}}", { when: ago(r.closedAt!) })}
            {r.reason ? ` · ${t(r.reason)}` : ""}
          </span>
        ),
    },
    ...(info && rows?.some((r) => !r.mine)
      ? [
          {
            id: "member",
            header: t("Member"),
            sortValue: (r: TTunnel) => r.userName,
            cell: (r: TTunnel) => r.userName,
          },
        ]
      : []),
    {
      id: "since",
      header: t("Opened"),
      sortValue: (r) => r.openedAt,
      cell: (r) => ago(r.openedAt),
    },
    {
      id: "traffic",
      header: t("Traffic"),
      align: "end",
      sortValue: (r) => r.bytesIn + r.bytesOut,
      cell: (r) => (
        <span className="font-mono text-xs">
          {bytes(r.bytesIn + r.bytesOut)}
        </span>
      ),
    },
    {
      id: "protection",
      header: t("Visitors"),
      cell: (r) =>
        r.protected ? (
          <span className="inline-flex items-center gap-1 text-xs">
            <IconLock className="size-3.5" aria-hidden /> {t("Password")}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{t("Public")}</span>
        ),
    },
    {
      id: "actions",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      cell: (r) =>
        r.status === "open" && (
          <span className="inline-flex gap-1.5">
            {r.mine && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() =>
                  r.protected ? password(r, false) : setProtecting(r)
                }
              >
                {r.protected ? t("Remove password") : t("Add password")}
              </Button>
            )}
            <Button size="xs" variant="outline" onClick={() => setClosing(r)}>
              {t("Close")}
            </Button>
          </span>
        ),
    },
  ]

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Tunnels")}
        description={t(
          "A public HTTPS address for a port on your own computer, for testing. It stays open until you close it or disconnect."
        )}
        actions={
          info?.may &&
          info.plan &&
          info.domain && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <IconPlus aria-hidden /> {t("New tunnel")}
            </Button>
          )
        }
      />

      {info && !info.domain ? (
        <EmptyState
          icon={IconWorldShare}
          title={t("Tunnels aren't set up yet")}
          description={t(
            "The platform admin turns them on with a domain for tunnels (APP_DOMAIN or TUNNEL_DOMAIN)."
          )}
        />
      ) : info && !info.plan ? (
        <EmptyState
          icon={IconWorldShare}
          title={t("Your plan doesn't include tunnels")}
          description={t(
            "Tunnels give your team a public address for an app on their own computer. Upgrade the workspace's plan on the Billing page to use them."
          )}
        />
      ) : (
        <>
          {info && !info.may && (
            <p className="rounded-lg bg-muted px-3 py-2 text-[13px]">
              {t(
                "You may not open tunnels in this workspace yet: the owner can allow it on your member page."
              )}
            </p>
          )}
          {info && !info.gateway.up && (
            <p
              role="alert"
              className="flex gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning-foreground"
            >
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t(
                "The tunnel gateway hasn't reported in the last minute: new tunnels may not connect."
              )}
            </p>
          )}
          {info?.may && rows && (
            <HowTo
              domain={info.domain}
              open={!rows.some((r) => r.mine)}
              onNew={() => setCreating(true)}
            />
          )}
          <DataTable
            label={t("Tunnels")}
            columns={columns}
            rows={rows}
            rowId={(r) => r._id}
            loading={!rows}
            empty={
              <EmptyState
                icon={IconWorldShare}
                title={t("No tunnels yet")}
                description={t(
                  "New tunnel gives you one command to paste in a terminal: your app on localhost gets a public address."
                )}
              />
            }
          />
          {info?.may && <SshKeys info={info} />}
          {info?.gateway.hostKey && (
            <p className="text-xs text-muted-foreground">
              {t("The gateway's host key")}:{" "}
              <span dir="ltr" className="font-mono">
                {info.gateway.hostKey}
              </span>
            </p>
          )}
        </>
      )}

      {creating && info && (
        <NewTunnel
          info={info}
          onClose={() => {
            setCreating(false)
            load()
          }}
        />
      )}
      <ConfirmDialog
        open={!!closing}
        onOpenChange={(open) => !open && setClosing(undefined)}
        title={t("Close this tunnel?")}
        description={t(
          "Its address stops working within 10 seconds, and the SSH command on the computer ends."
        )}
        confirmLabel={t("Close tunnel")}
        onConfirm={() => closing && close(closing)}
      />
      {protecting && (
        <PasswordDialog
          tunnel={protecting}
          onSave={async (chosen) => {
            await password(protecting, true, chosen)
            setProtecting(undefined)
          }}
          onClose={() => setProtecting(undefined)}
        />
      )}
      {login && (
        <LoginDialog
          url={login.url}
          login={login}
          onClose={() => setLogin(undefined)}
        />
      )}
    </Page>
  )
}

/** How it works, step by step; open until you have a tunnel of your own. */
function HowTo({
  domain,
  open,
  onNew,
}: {
  domain: string
  open: boolean
  onNew: () => void
}) {
  const { t } = useTranslation()
  const step = (n: number, title: React.ReactNode, body: React.ReactNode) => (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="font-medium">{title}</p>
        {body}
      </div>
    </li>
  )
  return (
    <details
      open={open}
      className="group rounded-xl border bg-card px-4 py-3 text-[13px] [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex cursor-pointer items-center gap-2 font-medium select-none">
        <IconInfoCircle className="size-4 text-muted-foreground" aria-hidden />
        {t("How to connect")}
        <span className="ms-auto text-xs font-normal text-muted-foreground group-open:hidden">
          {t("Show")}
        </span>
      </summary>
      <ol className="mt-4 flex flex-col gap-4">
        {step(
          1,
          t("Start your app on your computer"),
          <p className="text-muted-foreground">
            {t(
              "Note the port it runs on, e.g. http://localhost:3000. Any app works: a website, an API, a webhook receiver."
            )}
          </p>
        )}
        {step(
          2,
          t("Make a tunnel"),
          <p className="text-muted-foreground">
            {t(
              "Click New tunnel, enter that port, and optionally a name for the address and a password for visitors. You get one command."
            )}{" "}
            <button
              type="button"
              className="text-foreground underline underline-offset-2"
              onClick={onNew}
            >
              {t("New tunnel")}
            </button>
          </p>
        )}
        {step(
          3,
          t("Paste the command in a terminal on the same computer"),
          <ul className="list-disc ps-4 text-muted-foreground">
            <li>
              {t(
                "Windows 10 or 11: PowerShell or Command Prompt (ssh is built in)."
              )}
            </li>
            <li>{t("macOS: Terminal. Linux: any terminal.")}</li>
            <li>
              {t(
                "The first time it may say \"Permanently added … to the list of known hosts\": that's expected."
              )}
            </li>
          </ul>
        )}
        {step(
          4,
          t("Share the address it prints"),
          <p className="text-muted-foreground">
            {t(
              "It prints https://<name>.{{domain}}. Keep the terminal open: the address works while it runs. Press Ctrl+C to close it, or close it here.",
              { domain }
            )}
          </p>
        )}
      </ol>
      <div className="mt-4 flex flex-col gap-2 border-t pt-3 text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">
            {t("A password for visitors")}:{" "}
          </span>
          {t(
            "turn on \"Ask visitors for a password\" when you make the tunnel, or click Add password on an open one. Type your own or leave it empty to get one. Visitors sign in with the username visitor."
          )}
        </p>
        <p>
          <span className="font-medium text-foreground">
            {t("Each command works once")}:{" "}
          </span>
          {t(
            "its code expires 10 minutes after you make it. For a command you can reuse every day, add an SSH key below."
          )}
        </p>
        <p>
          <span className="font-medium text-foreground">
            {t("\"Blocked request\" or \"Invalid host header\"")}:{" "}
          </span>
          {t(
            "your dev server only accepts localhost. Allow the tunnel's domain, e.g. Vite: server.allowedHosts: [\".{{domain}}\"]; webpack: allowedHosts: \"all\".",
            { domain }
          )}
        </p>
      </div>
    </details>
  )
}

/** A password for an open tunnel: the member's own, or generated. */
function PasswordDialog({
  tunnel,
  onSave,
  onClose,
}: {
  tunnel: TTunnel
  onSave: (chosen?: string) => Promise<void>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [value, setValue] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            await onSave(value.trim() || undefined)
            setBusy(false)
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("Add a password")}</DialogTitle>
            <DialogDescription dir="ltr">{tunnel.url}</DialogDescription>
          </DialogHeader>
          <VisitorPassword value={value} onChange={setValue} />
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {t("Add password")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The visitor password field: optional, at least 8 characters. */
function VisitorPassword({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Field>
      <FieldLabel htmlFor="visitor-password">
        {t("Password (optional)")}
      </FieldLabel>
      <Input
        id="visitor-password"
        dir="ltr"
        autoComplete="new-password"
        minLength={8}
        maxLength={100}
        pattern="[^:\s]+"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("Leave empty to get one")}
      />
      <FieldDescription>
        {t(
          "At least 8 characters, no spaces or colons. Visitors sign in with the username visitor."
        )}
      </FieldDescription>
    </Field>
  )
}

/** "New tunnel": a port, an optional name and password, then the command. */
function NewTunnel({ info, onClose }: { info: TInfo; onClose: () => void }) {
  const { t } = useTranslation()
  const [port, setPort] = React.useState("3000")
  const [name, setName] = React.useState("")
  const [protect, setProtect] = React.useState(false)
  const [chosen, setChosen] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [made, setMade] = React.useState<TMade>()

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      setMade(
        await ThunderSDK.tunnels.createTunnelCode({
          body: {
            port: Number(port),
            password: protect,
            ...(protect && chosen.trim() ? { visitorPassword: chosen.trim() } : {}),
            ...(name.trim() ? { name: name.trim().toLowerCase() } : {}),
          },
        })
      )
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not make the tunnel"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {made ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("Paste this in a terminal")}</DialogTitle>
              <DialogDescription>
                {t(
                  "On the computer running your app (Windows, macOS or Linux). It prints your address and keeps it open until you press Ctrl+C."
                )}
              </DialogDescription>
            </DialogHeader>
            <CodeBlock code={made.command} lang="shell" wrap />
            <p className="text-xs text-muted-foreground">
              {t(
                "The code in it works once, within 10 minutes. Make a new one for each tunnel."
              )}
            </p>
            {made.url && (
              <p className="text-[13px]">
                {t("Your address")}:{" "}
                <span dir="ltr" className="font-mono">
                  {made.url}
                </span>
              </p>
            )}
            {made.login && (
              <div className="rounded-lg border px-3 py-2 text-[13px]">
                <p className="font-medium">{t("Visitors' login, shown once")}</p>
                <p dir="ltr" className="font-mono text-xs">
                  {made.login.username} / {made.login.password}
                </p>
              </div>
            )}
            <DialogFooter>
              <Button onClick={onClose}>{t("Done")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("New tunnel")}</DialogTitle>
              <DialogDescription>
                {t("Which port your app listens on, on your computer.")}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
              <Field>
                <FieldLabel htmlFor="tunnel-port">{t("Local port")}</FieldLabel>
                <Input
                  id="tunnel-port"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="tunnel-name">{t("Name (optional)")}</FieldLabel>
                <Input
                  id="tunnel-name"
                  value={name}
                  maxLength={24}
                  pattern="[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?"
                  onChange={(e) => setName(e.target.value)}
                  placeholder="shop-demo"
                />
                <FieldDescription dir="ltr">
                  https://{name.trim().toLowerCase() || "calm-river-42"}.
                  {info.domain}
                </FieldDescription>
              </Field>
            </div>
            <Field orientation="horizontal">
              <Switch
                id="tunnel-password"
                checked={protect}
                onCheckedChange={setProtect}
              />
              <FieldLabel htmlFor="tunnel-password">
                {t("Ask visitors for a password")}
              </FieldLabel>
            </Field>
            {protect && <VisitorPassword value={chosen} onChange={setChosen} />}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {t("Get the command")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function LoginDialog({
  url,
  login,
  onClose,
}: {
  url: string
  login: TLogin
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Visitors' login, shown once")}</DialogTitle>
          <DialogDescription dir="ltr">{url}</DialogDescription>
        </DialogHeader>
        <CodeBlock code={`${login.username} / ${login.password}`} />
        <DialogFooter>
          <Button onClick={onClose}>{t("Done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Optional: a key added once, then the same command every time, no code. */
function SshKeys({ info }: { info: TInfo }) {
  const { t } = useTranslation()
  const [keys, setKeys] = React.useState<TKey[]>()
  const [adding, setAdding] = React.useState(false)
  const [name, setName] = React.useState("")
  const [publicKey, setPublicKey] = React.useState("")

  const load = React.useCallback(() => {
    ThunderSDK.tunnels.listKeys().then(setKeys).catch(() => setKeys([]))
  }, [])
  React.useEffect(load, [load])

  const add = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      await ThunderSDK.tunnels.addKey({ body: { name, publicKey } })
      toast.success(t("Key added"))
      setAdding(false)
      setName("")
      setPublicKey("")
      load()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not add the key"))
    }
  }
  const remove = async (key: TKey) => {
    try {
      await ThunderSDK.tunnels.removeKey({ params: { id: key._id } })
      load()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not remove the key"))
    }
  }

  return (
    <Panel
      title={t("SSH keys (optional)")}
      description={t(
        "For daily use: with a key added, the same command works every time, without making a code."
      )}
      actions={
        <Button size="sm" variant="outline" className="h-7" onClick={() => setAdding(true)}>
          <IconKey aria-hidden /> {t("Add key")}
        </Button>
      }
      bodyClassName="flex flex-col gap-2 py-2 text-[13px]"
    >
      {keys?.length ? (
        <>
          <ul className="flex flex-col gap-1">
            {keys.map((k) => (
              <li key={k._id} className="flex items-center gap-2">
                <span className="font-medium">{k.name}</span>
                <span dir="ltr" className="min-w-0 truncate font-mono text-xs text-muted-foreground">
                  {k.fingerprint}
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  className="ms-auto"
                  onClick={() => remove(k)}
                >
                  {t("Remove")}
                </Button>
              </li>
            ))}
          </ul>
          {info.keyCommand && (
            <CodeBlock code={info.keyCommand} lang="shell" wrap />
          )}
        </>
      ) : (
        <p className="text-muted-foreground">{t("No keys: codes work without one.")}</p>
      )}
      {adding && (
        <Dialog open onOpenChange={setAdding}>
          <DialogContent>
            <form onSubmit={add} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{t("Add an SSH key")}</DialogTitle>
                <DialogDescription>
                  {t(
                    "Paste the line from your public key file, e.g. ~/.ssh/id_ed25519.pub. Never the private key."
                  )}
                </DialogDescription>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="key-name">{t("Name")}</FieldLabel>
                <Input
                  id="key-name"
                  required
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("Work laptop")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="key-value">{t("Public key")}</FieldLabel>
                <Textarea
                  id="key-value"
                  required
                  rows={4}
                  dir="ltr"
                  className="font-mono text-xs"
                  value={publicKey}
                  onChange={(e) => setPublicKey(e.target.value)}
                  placeholder="ssh-ed25519 AAAA… you@laptop"
                />
              </Field>
              <DialogFooter>
                <Button type="submit">{t("Add key")}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </Panel>
  )
}
