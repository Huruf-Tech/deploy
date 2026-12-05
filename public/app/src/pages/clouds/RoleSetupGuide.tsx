import { ThunderSDK } from "thunder-sdk"
import { Trans, useTranslation } from "react-i18next"
import { IconDownload, IconExternalLink } from "@tabler/icons-react"

import { KeyValue } from "@/components/console/key-value"
import { Button } from "@/components/ui/button"

type TSetup = NonNullable<
  Awaited<ReturnType<typeof ThunderSDK.clouds.get>>["setup"]
>

const CONSOLE =
  "https://console.aws.amazon.com/cloudformation/home#/stacks/create"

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
 * Finishing a role connection (PLAN §33.3), step by step: the one-click link
 * when the platform has one, else downloading the template and creating the
 * stack by hand. Ends where the Role ARN field below takes over.
 */
export function RoleSetupGuide({ setup }: { setup: TSetup }) {
  const { t } = useTranslation()
  const stackName = `huruf-deploy-${setup.connectionId}`
  const b = <strong className="font-medium text-foreground" />

  const parameters = (
    <KeyValue
      className="mt-2"
      items={[
        { label: t("Stack name"), value: stackName, copy: stackName },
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
  )
  const finish = [
    <li key="ack">
      <Trans
        t={t}
        i18nKey="On the last page, tick <b>I acknowledge that AWS CloudFormation might create IAM resources with custom names</b>, then <b>Submit</b> (or <b>Create stack</b>)."
        components={{ b }}
      />
    </li>,
    <li key="arn">
      <Trans
        t={t}
        i18nKey="Wait for <b>CREATE_COMPLETE</b> (under a minute), open the stack's <b>Outputs</b> tab, copy <b>RoleArn</b>, paste it below and press <b>Connect</b>."
        components={{ b }}
      />
    </li>,
  ]

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <p className="text-muted-foreground">
        {t(
          "This makes a role in your AWS account that only Huruf Deploy can use, with this connection's own external ID, and only for the machines it launches or you link. Delete the stack any time to take that access away."
        )}
      </p>
      {setup.quickCreateUrl ? (
        <ol className="flex list-decimal flex-col gap-3 ps-5 text-muted-foreground">
          <li>
            <Trans
              t={t}
              i18nKey="Sign in to the AWS account you're connecting, then press <b>Open CloudFormation</b>: the template and its parameters are filled in."
              components={{ b }}
            />
            <div className="mt-2">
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
            </div>
          </li>
          {finish}
        </ol>
      ) : (
        <ol className="flex list-decimal flex-col gap-3 ps-5 text-muted-foreground">
          <li>
            {t("Download the template.")}
            <div className="mt-2">
              <Button size="sm" variant="outline" onClick={downloadTemplate}>
                <IconDownload aria-hidden /> {t("Download the template")}
              </Button>
            </div>
          </li>
          <li>
            <Trans
              t={t}
              i18nKey="Sign in to the AWS account you're connecting and open <b>CloudFormation → Create stack → With new resources (standard)</b>. Any region works: roles aren't tied to one."
              components={{ b }}
            />
            <div className="mt-2">
              <Button
                size="sm"
                variant="outline"
                render={<a href={CONSOLE} target="_blank" rel="noreferrer" />}
                nativeButton={false}
              >
                <IconExternalLink aria-hidden /> {t("Open CloudFormation")}
              </Button>
            </div>
          </li>
          <li>
            <Trans
              t={t}
              i18nKey="Pick <b>Choose an existing template</b> and <b>Upload a template file</b>, choose <b>huruf-deploy-aws.yaml</b>, then <b>Next</b>."
              components={{ b }}
            />
          </li>
          <li>
            <Trans
              t={t}
              i18nKey="Enter the stack name and the three parameters exactly as below (use the copy buttons), then <b>Next</b>, and <b>Next</b> again on the options page."
              components={{ b }}
            />
            {parameters}
          </li>
          {finish}
        </ol>
      )}
    </div>
  )
}
