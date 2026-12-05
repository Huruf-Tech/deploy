import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { Link, useNavigate, useParams } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconArrowLeft,
  IconDownload,
  IconExternalLink,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Panel } from "@/components/console/panel"
import { KeyValue } from "@/components/console/key-value"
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { dateTime } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { ConnectionStatus } from "./ConnectionStatus"
import { providerName } from "./labels"
import { ServersDefaults } from "./ServersDefaults"

type TDetail = Awaited<ReturnType<typeof ThunderSDK.clouds.get>>

/** The CloudFormation template as a file, for "Upload a template file". */
async function downloadTemplate() {
  const yaml = await ThunderSDK.clouds.awsTemplate()
  const url = URL.createObjectURL(
    new Blob([String(yaml)], { type: "text/yaml" })
  )
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: "huruf-deploy-aws.yaml",
  })
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * One cloud connection (PLAN §33.5): its Connection (how we sign in) and,
 * apart from it, one section per feature that uses it (Servers).
 */
export default function ConnectionPage() {
  const { t } = useTranslation()
  const { id = "" } = useParams()
  const navigate = useNavigate()
  const { data, reload } = useCached(queries.cloud(id))
  const [removing, setRemoving] = React.useState(false)

  const changed = () => {
    reload()
    queries.clouds().invalidate()
  }

  if (!data) {
    return (
      <Page className="flex flex-col gap-4 py-5">
        <Skeleton className="h-14 rounded-[10px]" />
        <Skeleton className="h-40 rounded-[10px]" />
      </Page>
    )
  }

  return (
    <Page className="flex flex-col gap-4 py-5">
      <Button
        size="sm"
        variant="ghost"
        className="-mb-2 self-start text-muted-foreground"
        render={<Link to=".." relative="path" />}
        nativeButton={false}
      >
        <IconArrowLeft className="icon-flip-rtl" aria-hidden /> {t("Clouds")}
      </Button>
      <PageHeader
        title={data.name}
        status={<ConnectionStatus connection={data} />}
        description={providerName(data.provider)}
        actions={
          <Button
            size="sm"
            variant="outline"
            className="text-destructive-foreground"
            onClick={() => setRemoving(true)}
          >
            <IconTrash aria-hidden /> {t("Remove")}
          </Button>
        }
      />

      <SignInPanel connection={data} onChanged={changed} />
      <ServersDefaults connection={data} onSaved={changed} />

      <RemoveDialog
        open={removing}
        onOpenChange={setRemoving}
        connection={data}
        onRemoved={() => {
          queries.clouds().invalidate()
          queries.cloudPlan().invalidate()
          navigate("..", { relative: "path" })
        }}
      />
    </Page>
  )
}

/** The Connection section: the provider's side, nothing about servers. */
function SignInPanel({
  connection,
  onChanged,
}: {
  connection: TDetail
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const patch = async (body: Parameters<typeof ThunderSDK.clouds.update>[0]["body"]) => {
    setBusy(true)
    setError(null)
    try {
      const res = await ThunderSDK.clouds.update({
        params: { id: connection._id },
        body,
      })
      if (res.verified === false) setError(res.error ?? t("Could not sign in"))
      else toast.success(t("Saved"))
      onChanged()
    } catch (e) {
      setError(errorMessage(e) ?? t("Could not save"))
    } finally {
      setBusy(false)
    }
  }
  const verify = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await ThunderSDK.clouds.verify({
        params: { id: connection._id },
      })
      if (res.ok) toast.success(t("Signed in to account {{id}}", { id: res.accountId }))
      else setError(res.error ?? t("Could not sign in"))
      onChanged()
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? "").trim()
    const body = Object.fromEntries(
      ["roleArn", "accessKeyId", "secretAccessKey", "schedulerRoleArn"]
        .map((k) => [k, text(k)])
        .filter(([, v]) => v)
    )
    if (Object.keys(body).length) void patch(body)
  }

  const role = connection.auth.mode === "role"
  const setup = connection.setup
  const waiting = role && !connection.auth.roleArn

  return (
    <Panel
      title={t("Connection")}
      description={t("How we sign in to your account.")}
      actions={
        !waiting && (
          <Button size="sm" variant="outline" disabled={busy} onClick={verify}>
            <IconRefresh aria-hidden /> {t("Check again")}
          </Button>
        )
      }
      bodyClassName="flex flex-col gap-4 p-4"
    >
      {waiting && setup && (
        <ol className="flex list-decimal flex-col gap-3 ps-5 text-[13px]">
          <li>
            {t("Create the role in your AWS account with CloudFormation.")}
            <div className="mt-2 flex flex-wrap gap-2">
              {setup.quickCreateUrl && (
                <Button
                  size="sm"
                  render={
                    <a
                      href={setup.quickCreateUrl}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                  nativeButton={false}
                >
                  <IconExternalLink aria-hidden /> {t("Open CloudFormation")}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={downloadTemplate}>
                <IconDownload aria-hidden /> {t("Download the template")}
              </Button>
            </div>
            {!setup.quickCreateUrl && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t(
                  "In CloudFormation, create a stack, upload the template and enter these parameters:"
                )}
              </p>
            )}
            <KeyValue
              className="mt-2"
              items={[
                {
                  label: "ConnectionId",
                  value: setup.connectionId,
                  copy: setup.connectionId,
                },
                {
                  label: "ExternalId",
                  value: setup.externalId,
                  copy: setup.externalId,
                },
                {
                  label: "TrustedPrincipal",
                  value: setup.trustedPrincipal,
                  copy: setup.trustedPrincipal,
                },
              ]}
            />
          </li>
          <li>
            {t("When the stack is done, paste its RoleArn output here.")}
          </li>
        </ol>
      )}

      {!waiting && (
        <KeyValue
          items={[
            {
              label: t("Signs in with"),
              value: role ? t("A role (CloudFormation)") : t("Access keys"),
            },
            ...(connection.auth.roleArn
              ? [
                  {
                    label: t("Role"),
                    value: connection.auth.roleArn,
                    copy: connection.auth.roleArn,
                  },
                ]
              : []),
            ...(connection.auth.accessKeyId
              ? [
                  {
                    label: t("Access key ID"),
                    value: connection.auth.accessKeyId,
                    copy: connection.auth.accessKeyId,
                  },
                ]
              : []),
            ...(connection.accountId
              ? [
                  {
                    label: t("Account"),
                    value: connection.accountId,
                    copy: connection.accountId,
                  },
                ]
              : []),
            {
              label: t("Checked"),
              value: connection.verifiedAt
                ? dateTime(connection.verifiedAt)
                : t("Not yet"),
            },
          ]}
        />
      )}

      {(error || connection.error) && (
        <FieldError>{error ?? connection.error}</FieldError>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3">
        {role ? (
          <Field>
            <FieldLabel htmlFor="cloud-role">
              {waiting ? t("Role ARN") : t("Replace the role ARN")}
            </FieldLabel>
            <Input
              id="cloud-role"
              name="roleArn"
              dir="ltr"
              required={waiting}
              autoComplete="off"
              className="font-mono text-xs"
              placeholder="arn:aws:iam::123456789012:role/HurufDeploy-…"
            />
          </Field>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="cloud-key">
                  {t("New access key ID")}
                </FieldLabel>
                <Input
                  id="cloud-key"
                  name="accessKeyId"
                  dir="ltr"
                  autoComplete="off"
                  className="font-mono"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="cloud-secret">
                  {t("New secret access key")}
                </FieldLabel>
                <Input
                  id="cloud-secret"
                  name="secretAccessKey"
                  type="password"
                  dir="ltr"
                  autoComplete="off"
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="cloud-scheduler">
                {t("Scheduler role ARN")}
              </FieldLabel>
              <Input
                id="cloud-scheduler"
                name="schedulerRoleArn"
                dir="ltr"
                autoComplete="off"
                className="font-mono text-xs"
                defaultValue={connection.auth.schedulerRoleArn ?? ""}
              />
              <FieldDescription>
                {t(
                  "Power schedules need a role EventBridge Scheduler can use to start and stop machines."
                )}
              </FieldDescription>
            </Field>
          </>
        )}
        <Button type="submit" size="sm" className="self-start" disabled={busy}>
          {waiting ? t("Connect") : t("Save")}
        </Button>
      </form>
    </Panel>
  )
}

function RemoveDialog({
  open,
  onOpenChange,
  connection,
  onRemoved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  connection: TDetail
  onRemoved: () => void
}) {
  const { t } = useTranslation()
  const [schedules, setSchedules] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      await ThunderSDK.clouds.del({
        params: { id: connection._id },
        query: { removeSchedules: schedules ? "true" : "false" },
      })
      toast.success(t("Connection removed"))
      onOpenChange(false)
      onRemoved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not remove it"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("Remove {{name}}?", { name: connection.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              "Its machines keep running with their agents; you just can't start, stop or resize them from here any more."
            )}
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-start gap-2 text-[13px]">
          <Checkbox
            checked={schedules}
            onCheckedChange={(v) => setSchedules(!!v)}
            className="mt-0.5"
          />
          <span>
            {t("Remove their power schedules from AWS first")}
            <span className="block text-xs text-muted-foreground">
              {t("Otherwise they keep starting and stopping on schedule.")}
            </span>
          </span>
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={remove}>
            {t("Remove connection")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
