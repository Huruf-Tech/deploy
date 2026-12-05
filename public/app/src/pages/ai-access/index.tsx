import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { IconKey, IconPlus, IconTrash } from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Panel } from "@/components/console/panel"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { CodeBlock } from "@/components/console/code-block"
import { KeyValue } from "@/components/console/key-value"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { ago, dateTime } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { AuditTable } from "@/pages/audit/AuditTable"
import { encodeSecret, MCP_SCOPES, scopeLabel } from "./scopes"

type TConsent = Awaited<
  ReturnType<typeof ThunderSDK.oauth.consents>
>["results"][number]
type TKey = Awaited<
  ReturnType<typeof ThunderSDK.apiKeys.get>
>["results"][number]

const mcpUrl = () =>
  new URL(
    "/mcp",
    import.meta.env.VITE_API_BASE_URL || window.location.origin
  ).toString()

/**
 * AI access (PLAN §34.6): how to connect an assistant, which apps and keys
 * may act as you, and what they did.
 */
export default function AiAccessPage() {
  const { t } = useTranslation()
  const url = mcpUrl()
  const consents = useCached(queries.mcpConsents())
  const keys = useCached(queries.mcpKeys())
  const [creating, setCreating] = React.useState(false)
  const [revoking, setRevoking] = React.useState<TConsent | null>(null)
  const [deleting, setDeleting] = React.useState<TKey | null>(null)

  const appColumns: TColumn<TConsent>[] = [
    {
      id: "app",
      header: t("App"),
      cell: (c) => (
        <span className="flex min-w-36 items-center gap-2 font-medium">
          {c.client.name}
          {c.client.dynamic && (
            <Badge variant="outline">{t("Unverified app")}</Badge>
          )}
        </span>
      ),
    },
    {
      id: "scopes",
      header: t("May"),
      cell: (c) => <ScopeBadges scopes={c.scopes} />,
    },
    {
      id: "used",
      header: t("Last used"),
      className: "max-md:hidden",
      cell: (c) =>
        c.lastUsedAt ? (
          <span title={dateTime(c.lastUsedAt)}>{ago(c.lastUsedAt)}</span>
        ) : (
          t("Not yet")
        ),
    },
    {
      id: "revoke",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      sticky: true,
      cell: (c) => (
        <Button size="sm" variant="ghost" onClick={() => setRevoking(c)}>
          {t("Revoke")}
        </Button>
      ),
    },
  ]

  const keyColumns: TColumn<TKey>[] = [
    {
      id: "name",
      header: t("Key"),
      cell: (k) => (
        <span className="flex min-w-36 items-center gap-2 font-medium">
          <IconKey
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {k.name}
        </span>
      ),
    },
    {
      id: "scopes",
      header: t("May"),
      cell: (k) => <ScopeBadges scopes={k.scopes ?? []} />,
    },
    {
      id: "used",
      header: t("Last used"),
      className: "max-md:hidden",
      cell: (k) =>
        k.lastAccessAt ? (
          <span title={dateTime(k.lastAccessAt)}>{ago(k.lastAccessAt)}</span>
        ) : (
          t("Not yet")
        ),
    },
    {
      id: "delete",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      sticky: true,
      cell: (k) => (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("Delete {{name}}", { name: k.name })}
          onClick={() => setDeleting(k)}
        >
          <IconTrash />
        </Button>
      ),
    },
  ]

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("AI access")}
        description={t(
          "Let an AI assistant look at and work on your workspaces as you: never beyond what you may do yourself, and everything it does is in the audit log."
        )}
      />

      <Panel
        title={t("Connect an assistant")}
        bodyClassName="flex flex-col gap-4 p-4"
      >
        <KeyValue items={[{ label: t("Server URL"), value: url, copy: url }]} />
        <Tabs defaultValue="apps">
          <TabsList>
            <TabsTrigger value="apps">{t("Claude, ChatGPT")}</TabsTrigger>
            <TabsTrigger value="code">{t("Claude Code")}</TabsTrigger>
            <TabsTrigger value="key">{t("With an API key")}</TabsTrigger>
          </TabsList>
          <TabsContent value="apps" className="pt-3 text-[13px]">
            <ol className="flex list-decimal flex-col gap-1.5 ps-5 text-muted-foreground">
              <li>
                {t(
                  "In the app's settings, open Connectors and add a custom connector."
                )}
              </li>
              <li>{t("Paste the server URL above.")}</li>
              <li>
                {t(
                  "Sign in to Huruf Deploy when asked, and choose what it may do."
                )}
              </li>
            </ol>
          </TabsContent>
          <TabsContent value="code" className="flex flex-col gap-2 pt-3">
            <p className="text-[13px] text-muted-foreground">
              {t(
                "Run this, then sign in to Huruf Deploy in the browser it opens:"
              )}
            </p>
            <CodeBlock
              code={`claude mcp add --transport http huruf-deploy ${url}`}
              lang="shell"
              wrap
            />
          </TabsContent>
          <TabsContent value="key" className="flex flex-col gap-3 pt-3">
            <p className="text-[13px] text-muted-foreground">
              {t(
                "For a client that can't sign in: a key for this workspace, sent as the X-Api-Key header."
              )}
            </p>
            <Button
              size="sm"
              className="self-start"
              onClick={() => setCreating(true)}
            >
              <IconPlus aria-hidden /> {t("Create a key for an assistant")}
            </Button>
          </TabsContent>
        </Tabs>
      </Panel>

      <Panel title={t("Connected apps")} bodyClassName="p-0">
        <DataTable
          label={t("Connected apps")}
          columns={appColumns}
          rows={consents.data?.results}
          rowId={(c) => c._id}
          loading={consents.isLoading}
          className="rounded-none border-0"
          empty={t("No app is connected.")}
        />
      </Panel>

      <Panel title={t("Keys for assistants")} bodyClassName="p-0">
        <DataTable
          label={t("Keys for assistants")}
          columns={keyColumns}
          rows={keys.data ?? undefined}
          rowId={(k) => k._id}
          loading={keys.isLoading}
          className="rounded-none border-0"
          empty={t("No keys for assistants.")}
        />
      </Panel>

      <Panel title={t("What assistants did")} bodyClassName="p-0">
        <AuditTable
          filters={{ via: "mcp" }}
          label={t("What assistants did")}
          empty={t("Nothing yet.")}
          bare
        />
      </Panel>

      <CreateKeyDialog
        open={creating}
        onOpenChange={setCreating}
        url={url}
        onCreated={() => keys.reload()}
      />
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={t("Revoke {{name}}?", { name: revoking?.client.name })}
        description={t(
          "It's signed out everywhere at once and has to ask you again to come back."
        )}
        confirmLabel={t("Revoke")}
        onConfirm={async () => {
          try {
            await ThunderSDK.oauth.revokeConsent({
              params: { id: revoking!._id },
            })
            toast.success(t("Revoked"))
            setRevoking(null)
            consents.reload()
          } catch (e) {
            toast.error(errorMessage(e) ?? t("Could not revoke it"))
          }
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("Delete {{name}}?", { name: deleting?.name })}
        description={t("Anything using this key stops working at once.")}
        confirmLabel={t("Delete key")}
        onConfirm={async () => {
          try {
            await ThunderSDK.apiKeys.del({ params: { id: deleting!._id } })
            toast.success(t("Key deleted"))
            setDeleting(null)
            keys.reload()
          } catch (e) {
            toast.error(errorMessage(e) ?? t("Could not delete it"))
          }
        }}
      />
    </Page>
  )
}

function ScopeBadges({ scopes }: { scopes: string[] }) {
  const { t } = useTranslation()
  const mine = MCP_SCOPES.filter((s) => scopes.includes(s))
  return (
    <span className="flex flex-wrap gap-1">
      {mine.length ? (
        mine.map((s) => (
          <Badge key={s} variant="secondary">
            {scopeLabel(t, s)}
          </Badge>
        ))
      ) : (
        <span className="text-muted-foreground">{t("Other access")}</span>
      )}
    </span>
  )
}

/** A key for this workspace with the tiers ticked; its secret is shown once. */
function CreateKeyDialog({
  open,
  onOpenChange,
  url,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  url: string
  onCreated: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = React.useState("Claude Code")
  const [scopes, setScopes] = React.useState<string[]>([
    "mcp.read",
    "mcp.operate",
  ])
  const [secret, setSecret] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setSecret(null)
      setError(null)
    }
  }
  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const value = encodeSecret()
      const workspace = ThunderSDK.plugins.essentials.getTenant()
      await ThunderSDK.apiKeys.create({
        body: {
          name: name.trim(),
          secret: value,
          scopes,
          resourceGrant: workspace ? { [workspace]: scopes } : {},
        },
      })
      setSecret(value)
      onCreated()
    } catch (e) {
      setError(errorMessage(e) ?? t("Could not create the key"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("A key for an assistant")}</DialogTitle>
          <DialogDescription>
            {t(
              "It works in this workspace only, as you, within what you tick."
            )}
          </DialogDescription>
        </DialogHeader>
        {secret ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-lg bg-warning-soft p-3 text-[13px] text-warning-foreground">
              {t("Copy it now: it isn't shown again.")}
            </p>
            <CodeBlock code={secret} label={t("API key")} wrap />
            <p className="text-[13px] text-muted-foreground">
              {t("For Claude Code:")}
            </p>
            <CodeBlock
              code={`claude mcp add --transport http huruf-deploy ${url} --header "X-Api-Key: ${secret}"`}
              lang="shell"
              wrap
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="mcp-key-name">{t("Name")}</FieldLabel>
              <Input
                id="mcp-key-name"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">
                {t("It may")}
              </legend>
              {MCP_SCOPES.map((s) => (
                <label key={s} className="flex items-center gap-2 text-[13px]">
                  <Checkbox
                    checked={scopes.includes(s)}
                    onCheckedChange={(on) =>
                      setScopes(
                        on ? [...scopes, s] : scopes.filter((x) => x !== s)
                      )
                    }
                  />
                  {scopeLabel(t, s)}
                </label>
              ))}
            </fieldset>
            {error && <FieldError>{error}</FieldError>}
          </div>
        )}
        <DialogFooter>
          {secret ? (
            <Button onClick={() => close(false)}>{t("Done")}</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                {t("Cancel")}
              </Button>
              <Button
                disabled={busy || name.trim().length < 2 || !scopes.length}
                onClick={create}
              >
                {t("Create key")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
