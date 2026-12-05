import * as React from "react"
import { withStepUp } from "@/lib/step-up"
import { getLocalPath } from "@/core/lib/utils"
import { ThunderSDK } from "thunder-sdk"
import { Link, useNavigate } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { IconCloud, IconPlus } from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { EmptyState } from "@/components/console/empty-state"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { dateTime } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { ConnectionStatus } from "./ConnectionStatus"
import { providerName, type TCloud } from "./labels"

/**
 * Clouds (PLAN §33.2): the user's own cloud accounts, usable in every
 * workspace they own whose plan includes cloud machines.
 */
export default function CloudsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data, isLoading, reload } = useCached(queries.clouds())
  const plan = useCached(queries.cloudPlan()).data
  const [connecting, setConnecting] = React.useState(false)

  const columns: TColumn<TCloud>[] = [
    {
      id: "name",
      header: t("Connection"),
      sortValue: (c) => c.name,
      cell: (c) => (
        <span className="flex min-w-40 items-center gap-2 font-medium">
          <IconCloud
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {c.name}
        </span>
      ),
    },
    {
      id: "provider",
      header: t("Cloud"),
      cell: (c) => providerName(c.provider),
    },
    {
      id: "account",
      header: t("Account"),
      className: "max-md:hidden",
      cell: (c) =>
        c.accountId ? (
          <span dir="ltr" className="font-mono text-xs">
            {c.accountId}
          </span>
        ) : (
          "—"
        ),
    },
    {
      id: "status",
      header: t("Status"),
      cell: (c) => <ConnectionStatus connection={c} />,
    },
    {
      id: "servers",
      header: t("Servers"),
      className: "max-sm:hidden",
      cell: (c) =>
        c.features.servers.enabled ? (
          t("On")
        ) : (
          <span className="text-muted-foreground">{t("Off")}</span>
        ),
    },
    {
      id: "created",
      header: t("Added"),
      className: "max-lg:hidden",
      sortValue: (c) => c.createdAt,
      cell: (c) => (
        <span className="text-xs text-muted-foreground">
          {dateTime(c.createdAt, { dateStyle: "medium" })}
        </span>
      ),
    },
  ]

  const full = !!plan && plan.used >= plan.connections
  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Clouds")}
        description={t(
          "Your own cloud accounts. Launch and manage machines in them from any workspace you own."
        )}
        actions={
          plan?.enabled && (
            <Button
              size="sm"
              disabled={full}
              title={full ? t("Your plan's connections are used") : undefined}
              onClick={() => setConnecting(true)}
            >
              <IconPlus aria-hidden /> {t("Connect a cloud")}
            </Button>
          )
        }
      />
      {plan && !plan.enabled ? (
        <EmptyState
          icon={IconCloud}
          title={t("Your plan doesn't include cloud machines")}
          description={t(
            "Upgrade a workspace you own to connect AWS and launch machines from here."
          )}
          action={
            <Button
              size="sm"
              render={<Link to={getLocalPath("configuration/plan")} />}
              nativeButton={false}
            >
              {t("See plans")}
            </Button>
          }
        />
      ) : (
        <DataTable
          label={t("Clouds")}
          columns={columns}
          rows={data}
          rowId={(c) => c._id}
          loading={isLoading}
          empty={t(
            "No clouds yet. Connect an AWS account to launch machines from Add server."
          )}
          onRowClick={(c) => navigate(`./${c._id}`)}
        />
      )}
      {plan?.enabled && (
        <p className="text-xs text-muted-foreground">
          {t("{{used}} of {{max}} connections on your plan", {
            used: plan.used,
            max: plan.connections,
          })}
        </p>
      )}
      <ConnectDialog
        open={connecting}
        onOpenChange={setConnecting}
        roleAvailable={plan?.roleAvailable ?? false}
        onConnected={(id) => {
          reload()
          queries.cloudPlan().invalidate()
          navigate(`./${id}`)
        }}
      />
    </Page>
  )
}

/** Connect AWS: a role made by CloudFormation (finished on its page), or access keys. */
function ConnectDialog({
  open,
  onOpenChange,
  roleAvailable,
  onConnected,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  roleAvailable: boolean
  onConnected: (id: string) => void
}) {
  const { t } = useTranslation()
  const [mode, setMode] = React.useState<"role" | "keys">("role")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const signIn = roleAvailable ? mode : "keys"

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? "").trim()
    setBusy(true)
    setError(null)
    try {
      const { _id } = await withStepUp(() =>
        ThunderSDK.clouds.create({
          body: {
            name: text("name"),
            provider: "aws",
            auth:
              signIn === "role"
                ? { mode: "role" }
                : {
                    mode: "keys",
                    accessKeyId: text("accessKeyId"),
                    secretAccessKey: text("secretAccessKey"),
                    ...(text("schedulerRoleArn")
                      ? { schedulerRoleArn: text("schedulerRoleArn") }
                      : {}),
                  },
          },
        })
      )
      toast.success(
        signIn === "role"
          ? t("Now create the role in your AWS account")
          : t("AWS connected")
      )
      onOpenChange(false)
      onConnected(_id)
    } catch (e) {
      setError(errorMessage(e) ?? t("Could not connect it"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form
          key={String(open)}
          onSubmit={submit}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{t("Connect AWS")}</DialogTitle>
            <DialogDescription>
              {t(
                "Machines run in your account and AWS bills you for them. We only touch the machines we launch or you link."
              )}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="cloud-name">{t("Name")}</FieldLabel>
            <Input
              id="cloud-name"
              name="name"
              required
              maxLength={60}
              placeholder={t("e.g. Production AWS")}
              autoComplete="off"
            />
          </Field>
          <Tabs value={signIn} onValueChange={(v) => setMode(v as "role")}>
            <TabsList className="w-full">
              <TabsTrigger value="role" disabled={!roleAvailable}>
                {t("Role (recommended)")}
              </TabsTrigger>
              <TabsTrigger value="keys">{t("Access keys")}</TabsTrigger>
            </TabsList>
            <TabsContent value="role" className="pt-3">
              <p className="text-[13px] text-muted-foreground">
                {t(
                  "Next, a CloudFormation stack makes a role in your account that only we can use, with this connection's own external ID. No keys leave your account."
                )}
              </p>
            </TabsContent>
            <TabsContent value="keys" className="flex flex-col gap-3 pt-3">
              {!roleAvailable && (
                <p className="text-xs text-muted-foreground">
                  {t(
                    "This platform has no AWS identity of its own, so connect with an IAM user's access keys."
                  )}
                </p>
              )}
              <Field>
                <FieldLabel htmlFor="cloud-key">
                  {t("Access key ID")}
                </FieldLabel>
                <Input
                  id="cloud-key"
                  name="accessKeyId"
                  dir="ltr"
                  required={signIn === "keys"}
                  autoComplete="off"
                  className="font-mono"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="cloud-secret">
                  {t("Secret access key")}
                </FieldLabel>
                <Input
                  id="cloud-secret"
                  name="secretAccessKey"
                  type="password"
                  dir="ltr"
                  required={signIn === "keys"}
                  autoComplete="off"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="cloud-scheduler">
                  {t("Scheduler role ARN (optional)")}
                </FieldLabel>
                <Input
                  id="cloud-scheduler"
                  name="schedulerRoleArn"
                  dir="ltr"
                  autoComplete="off"
                  className="font-mono text-xs"
                  placeholder="arn:aws:iam::123456789012:role/…"
                />
                <FieldDescription>
                  {t(
                    "Power schedules need a role EventBridge Scheduler can use to start and stop machines."
                  )}
                </FieldDescription>
              </Field>
            </TabsContent>
          </Tabs>
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {signIn === "role" ? t("Continue") : t("Connect")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
