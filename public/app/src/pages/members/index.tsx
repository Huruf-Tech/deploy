import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { useNavigate } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { IconUserPlus, IconUsers } from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { EmptyState } from "@/components/console/empty-state"
import { StatusBadge } from "@/components/console/status"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAccess } from "@/hooks/use-access"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { dateTime } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { hoursLabel, roleLabel, type TMember } from "./labels"

/**
 * Members and their access (PLAN §32.9): the owner sees everyone, a lead
 * their own team. Everyone else is told who manages access.
 */
export default function MembersPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { canManage, owner } = useAccess()
  const { data, isLoading, reload } = useCached(queries.accessMembers())
  const [inviting, setInviting] = React.useState(false)

  if (!canManage) {
    return (
      <Page className="flex flex-col gap-4 py-5">
        <PageHeader title={t("Members")} />
        <EmptyState
          icon={IconUsers}
          title={t("The owner and team leads manage access")}
          description={t(
            "Ask them to give you access to more servers or projects."
          )}
        />
      </Page>
    )
  }

  const columns: TColumn<TMember>[] = [
    {
      id: "name",
      header: t("Member"),
      sortValue: (m) => m.name,
      cell: (m) => (
        <div className="min-w-40">
          <div className="font-medium">{m.name}</div>
          <div dir="ltr" className="truncate text-xs text-muted-foreground">
            {m.email}
          </div>
        </div>
      ),
    },
    {
      id: "role",
      header: t("Role"),
      sortValue: (m) => m.role,
      cell: (m) => (
        <div className="flex flex-col">
          <span>{roleLabel(t, m.role)}</span>
          {m.invitedBy && (
            <span className="text-xs text-muted-foreground">
              {t("Reports to {{name}}", { name: m.invitedBy })}
            </span>
          )}
        </div>
      ),
    },
    {
      id: "access",
      header: t("Access"),
      align: "end",
      sortValue: (m) => m.grants,
      cell: (m) =>
        m.grants
          ? t("{{count}} grants", { count: m.grants })
          : t("Nothing yet"),
    },
    {
      id: "hours",
      header: t("Working hours"),
      className: "max-lg:hidden",
      cell: (m) => (
        <span className="block max-w-72 truncate text-xs text-muted-foreground">
          {hoursLabel(t, i18n.language, m.schedule)}
        </span>
      ),
    },
    {
      id: "twoFactor",
      header: t("2FA"),
      className: "max-md:hidden",
      sortValue: (m) => (m.twoFactor ? 1 : 0),
      cell: (m) =>
        m.twoFactor ? (
          <StatusBadge state="active" label={t("On")} />
        ) : (
          <StatusBadge state="warning" label={t("Off")} />
        ),
    },
    {
      id: "until",
      header: t("Until"),
      className: "max-lg:hidden",
      cell: (m) =>
        m.expiresAt ? (
          <span className="text-xs text-muted-foreground">
            {dateTime(m.expiresAt, { dateStyle: "medium" })}
          </span>
        ) : (
          "—"
        ),
    },
  ]

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Members")}
        description={
          owner
            ? t(
                "Members see only the servers and projects you give them, during their working hours."
              )
            : t(
                "Your team sees only what you give them, within what you may share."
              )
        }
        actions={
          <Button size="sm" onClick={() => setInviting(true)}>
            <IconUserPlus aria-hidden /> {t("Invite")}
          </Button>
        }
      />
      <DataTable
        label={t("Members")}
        columns={columns}
        rows={data}
        rowId={(m) => m._id}
        loading={isLoading}
        empty={t("No members yet. Invite someone, then give them access.")}
        onRowClick={(m) => navigate(`./${m._id}`)}
      />
      <InviteDialog
        open={inviting}
        onOpenChange={setInviting}
        owner={owner}
        onInvited={reload}
      />
    </Page>
  )
}

/** Invites by email through thunder-core; the link opens the account app. */
function InviteDialog({
  open,
  onOpenChange,
  owner,
  onInvited,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: boolean
  onInvited: () => void
}) {
  const { t } = useTranslation()
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState("member")
  const [busy, setBusy] = React.useState(false)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await ThunderSDK.tenantInvites.create({
        body: {
          email: email.trim(),
          role,
          url: `${window.location.origin}/auth/invite/{{_id}}`,
        },
      })
      toast.success(t("Invitation sent to {{email}}", { email }))
      setEmail("")
      onOpenChange(false)
      onInvited()
    } catch (err) {
      toast.error(errorMessage(err) ?? t("Could not send the invitation"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={send} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("Invite someone")}</DialogTitle>
            <DialogDescription>
              {t(
                "They see nothing until you give them access, once they've joined."
              )}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="invite-email">{t("Email")}</FieldLabel>
            <Input
              id="invite-email"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
              required
            />
          </Field>
          {owner && (
            <Field>
              <FieldLabel>{t("Role")}</FieldLabel>
              <Select
                items={[
                  { value: "member", label: t("Member") },
                  { value: "lead", label: t("Team lead") },
                  { value: "cloudOperator", label: t("Cloud operator") },
                ]}
                value={role}
                onValueChange={(v) => v && setRole(v)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">{t("Member")}</SelectItem>
                  <SelectItem value="lead">{t("Team lead")}</SelectItem>
                  <SelectItem value="cloudOperator">
                    {t("Cloud operator")}
                  </SelectItem>
                </SelectContent>
              </Select>
              <FieldDescription>
                {role === "lead"
                  ? t(
                      "A team lead invites their own team and passes on the access you mark as shareable."
                    )
                  : role === "cloudOperator"
                    ? t(
                        "A member who can also start, stop or launch machines with the cloud connections you share with them."
                      )
                    : t("A member can't invite anyone.")}
              </FieldDescription>
            </Field>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={busy || !email.trim()}>
              {t("Send invitation")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
