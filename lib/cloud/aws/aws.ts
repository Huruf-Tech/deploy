import {
  type _InstanceType,
  AuthorizeSecurityGroupIngressCommand,
  CreateSecurityGroupCommand,
  CreateTagsCommand,
  DescribeImagesCommand,
  DescribeInstancesCommand,
  DescribeInstanceTypesCommand,
  DescribeKeyPairsCommand,
  DescribeRegionsCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVolumesCommand,
  DescribeVpcsCommand,
  EC2Client,
  GetConsoleOutputCommand,
  type Instance,
  ModifyInstanceAttributeCommand,
  ModifyVolumeCommand,
  RebootInstancesCommand,
  RunInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
  waitUntilInstanceStopped,
} from "@aws-sdk/client-ec2";
import {
  AssumeRoleCommand,
  GetCallerIdentityCommand,
  STSClient,
} from "@aws-sdk/client-sts";
import {
  CreateScheduleCommand,
  CreateScheduleGroupCommand,
  DeleteScheduleCommand,
  DeleteScheduleGroupCommand,
  ListSchedulesCommand,
  SchedulerClient,
} from "@aws-sdk/client-scheduler";
import {
  DescribeInstanceInformationCommand,
  GetParameterCommand,
  SendCommandCommand,
  SSMClient,
} from "@aws-sdk/client-ssm";
import { GetProductsCommand, PricingClient } from "@aws-sdk/client-pricing";
import { Response } from "@/core/http/response.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { keyring } from "@/lib/services.ts";
import { inSchedule } from "@/lib/access/schedule.ts";
import { powerEvents } from "@/lib/cloud/power.ts";
import {
  type CloudProvider,
  MANAGED_TAG,
  type TArch,
  type TCloudInstance,
  type TCloudSize,
  type TConnection,
  type TInstanceState,
  type TLaunchSpec,
} from "@/lib/cloud/provider.ts";
import { MESH_PORT } from "@/schemas/infrastructure/network.ts";
import type { TAccessSchedule } from "@/schemas/security/access.ts";

/**
 * AWS (PLAN §33): EC2 machines through a role in the user's account (or
 * access keys), power schedules through EventBridge Scheduler there.
 */

type TCreds = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
};

const DAY_NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const SECURITY_GROUP = "huruf-deploy";
/** The private network's UDP ports: the machine's own and its partitions' (§27). */
const MESH_PORTS = { from: MESH_PORT, to: MESH_PORT + 200 };

const credentials = new BoundedCache<string, TCreds>({
  maxEntries: 1_000,
  ttlMs: 50 * 60_000,
});
const images = new BoundedCache<string, string>({
  maxEntries: 200,
  ttlMs: 60 * 60_000,
});
/** Every size offered in a region, per processor: AWS changes it rarely. */
const regionTypes = new BoundedCache<string, TCloudSize[]>({
  maxEntries: 100,
  ttlMs: 24 * 60 * 60_000,
});
/** A region's on-demand Linux prices, a month each, by size. */
const regionPriceLists = new BoundedCache<string, Map<string, number>>({
  maxEntries: 50,
  ttlMs: 24 * 60 * 60_000,
});

/** AWS's errors as the user's: what failed and why, never a 500. */
async function aws<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof Response) throw error;
    const e = error as { name?: string; message?: string };
    const denied = /AccessDenied|UnauthorizedOperation|AuthFailure/i.test(
      e.name ?? "",
    );
    throw Response.badRequest(
      denied
        ? `AWS refused to ${what}: the connection's role or keys don't allow it`
        : `AWS couldn't ${what}: ${e.message ?? e.name ?? "unknown error"}`,
    );
  }
}

const tagsOf = (i: { Tags?: { Key?: string; Value?: string }[] }) =>
  Object.fromEntries((i.Tags ?? []).map((t) => [t.Key ?? "", t.Value ?? ""]));

const toInstance = (i: Instance): TCloudInstance => {
  const tags = tagsOf(i);
  return {
    id: i.InstanceId!,
    ...(tags.Name ? { name: tags.Name } : {}),
    type: String(i.InstanceType),
    state: (i.State?.Name ?? "pending") as TInstanceState,
    arch: i.Architecture === "arm64" ? "arm64" : "amd64",
    ...(i.PublicIpAddress ? { publicIp: i.PublicIpAddress } : {}),
    ...(i.PrivateIpAddress ? { privateIp: i.PrivateIpAddress } : {}),
    ...(i.LaunchTime ? { launchedAt: new Date(i.LaunchTime) } : {}),
    managed: tags[MANAGED_TAG] === "true",
  };
};

const rootVolume = (i: Instance) =>
  i.BlockDeviceMappings?.find((b) => b.DeviceName === i.RootDeviceName)?.Ebs
    ?.VolumeId;

/** The scheduler's role: the template names it after the connection. */
function schedulerRole(c: TConnection) {
  if (c.auth.mode === "keys") {
    if (!c.auth.schedulerRoleArn) {
      throw Response.badRequest(
        "Add the scheduler role's ARN to the connection to use power schedules",
      );
    }
    return c.auth.schedulerRoleArn;
  }
  const account = c.accountId ?? c.auth.roleArn?.split(":")[4];
  return `arn:aws:iam::${account}:role/HurufDeployScheduler-${c._id}`;
}

export class AwsProvider implements CloudProvider {
  readonly capabilities = {
    powerSchedules: true,
    resize: true,
    growDisk: true,
    import: true,
    remoteInstall: true,
    consoleOutput: true,
  };

  /** Temporary credentials (§33.3): the role, assumed with the connection's external ID. */
  async credentials(c: TConnection): Promise<TCreds> {
    const key = `${c._id}:${c.updatedAt.getTime()}`;
    const hit = credentials.get(key);
    if (hit) return hit;

    let creds: TCreds;
    if (c.auth.mode === "keys") {
      creds = {
        accessKeyId: c.auth.accessKeyId,
        secretAccessKey: await keyring.decrypt(
          { kind: "user", ref: c.user },
          c.auth.secretEnc,
          `cloud:${c._id}`,
        ),
      };
    } else {
      const { roleArn, externalId } = c.auth;
      if (!roleArn) {
        throw Response.badRequest(
          "Finish connecting first: paste the role's ARN from CloudFormation",
        );
      }
      const out = await aws(
        "let us in",
        () =>
          new STSClient({ region: "us-east-1" }).send(
            new AssumeRoleCommand({
              RoleArn: roleArn,
              RoleSessionName: `huruf-deploy-${c._id}`,
              ExternalId: externalId,
              DurationSeconds: 3_600,
            }),
          ),
      );
      creds = {
        accessKeyId: out.Credentials!.AccessKeyId!,
        secretAccessKey: out.Credentials!.SecretAccessKey!,
        sessionToken: out.Credentials!.SessionToken,
      };
    }
    credentials.set(key, creds);
    return creds;
  }

  private async ec2(c: TConnection, region: string) {
    return new EC2Client({ region, credentials: await this.credentials(c) });
  }

  async verify(c: TConnection) {
    const sts = new STSClient({
      region: "us-east-1",
      credentials: await this.credentials(c),
    });
    const me = await aws(
      "say which account this is",
      () => sts.send(new GetCallerIdentityCommand({})),
    );
    // Reading works too: the role's policy is in place.
    await this.regions(c);
    return { accountId: me.Account! };
  }

  async regions(c: TConnection) {
    const ec2 = await this.ec2(c, "us-east-1");
    const out = await aws(
      "list regions",
      () => ec2.send(new DescribeRegionsCommand({})),
    );
    return (out.Regions ?? []).map((r) => r.RegionName!).sort();
  }

  /**
   * Every size AWS offers in the region for the processor (hundreds), or only
   * the connection's allowed sizes when it lists them (§33.5). Cached a day:
   * the list is the region's, not the account's.
   */
  async sizes(c: TConnection, region: string, arch: TArch) {
    const all = await this.regionSizes(c, region, arch);
    const allowed = c.features.servers.defaults.allowedTypes;
    if (!allowed?.length) return all;
    const only = new Set(allowed);
    return all.filter((s) => only.has(s.type));
  }

  private async regionSizes(c: TConnection, region: string, arch: TArch) {
    const key = `${region}:${arch}`;
    const hit = regionTypes.get(key);
    if (hit) return hit;

    const ec2 = await this.ec2(c, region);
    const [prices, described] = await Promise.all([
      this.regionPrices(c, region),
      (async () => {
        const found = [];
        let NextToken: string | undefined;
        // Without names, DescribeInstanceTypes describes the region's own.
        do {
          const out = await aws("list the sizes", () =>
            ec2.send(
              new DescribeInstanceTypesCommand({
                Filters: [{
                  Name: "processor-info.supported-architecture",
                  Values: [arch === "arm64" ? "arm64" : "x86_64"],
                }],
                MaxResults: 100,
                NextToken,
              }),
            ));
          found.push(...out.InstanceTypes ?? []);
          NextToken = out.NextToken;
        } while (NextToken && found.length < 2_000);
        return found;
      })(),
    ]);

    const sizes = described
      // Sizes that can't run on demand (some only reserved or spot) can't be launched here.
      .filter((t) => t.SupportedUsageClasses?.includes("on-demand") ?? true)
      .map((t): TCloudSize => {
        const type = String(t.InstanceType);
        const price = prices.get(type);
        const gpus = (t.GpuInfo?.Gpus ?? []).reduce(
          (n, g) => n + (g.Count ?? 0),
          0,
        );
        return {
          type,
          vcpu: t.VCpuInfo?.DefaultVCpus ?? 0,
          memMb: t.MemoryInfo?.SizeInMiB ?? 0,
          arch,
          ...(price === undefined ? {} : { monthlyUsd: price }),
          ...(t.CurrentGeneration === false
            ? { previousGeneration: true }
            : {}),
          ...(gpus ? { gpus } : {}),
        };
      })
      .sort((a, b) =>
        a.vcpu - b.vcpu || a.memMb - b.memMb ||
        (a.monthlyUsd ?? Infinity) - (b.monthlyUsd ?? Infinity) ||
        a.type.localeCompare(b.type)
      );
    regionTypes.set(key, sizes);
    return sizes;
  }

  /**
   * The region's on-demand Linux prices, 730 hours a month, by size: the
   * whole list in pages of 100 (about ten calls), not a call per size.
   * Empty when the price list can't be read; launching works without it.
   */
  private async regionPrices(c: TConnection, region: string) {
    const hit = regionPriceLists.get(region);
    if (hit) return hit;
    const filter = (Field: string, Value: string) => ({
      Type: "TERM_MATCH" as const,
      Field,
      Value,
    });
    type TTerm = {
      priceDimensions?: Record<string, { pricePerUnit?: { USD?: string } }>;
    };
    const prices = new Map<string, number>();
    try {
      const pricing = new PricingClient({
        region: "us-east-1",
        credentials: await this.credentials(c),
      });
      let NextToken: string | undefined;
      let pages = 0;
      do {
        const out = await pricing.send(
          new GetProductsCommand({
            ServiceCode: "AmazonEC2",
            Filters: [
              filter("regionCode", region),
              filter("operatingSystem", "Linux"),
              filter("tenancy", "Shared"),
              filter("preInstalledSw", "NA"),
              filter("capacitystatus", "Used"),
              filter("licenseModel", "No License required"),
            ],
            MaxResults: 100,
            NextToken,
          }),
        );
        for (const raw of out.PriceList ?? []) {
          const doc = JSON.parse(typeof raw === "string" ? raw : String(raw));
          const type = doc?.product?.attributes?.instanceType;
          const term: TTerm | undefined = Object.values(
            doc?.terms?.OnDemand ?? {},
          )[0] as TTerm | undefined;
          const usd = Object.values(term?.priceDimensions ?? {})[0]
            ?.pricePerUnit?.USD;
          if (type && usd && Number(usd) > 0) {
            prices.set(type, Math.round(Number(usd) * 730 * 100) / 100);
          }
        }
        NextToken = out.NextToken;
      } while (NextToken && ++pages < 40);
    } catch {
      // No prices shown; launching still works.
    }
    // Only a list that came back is kept; a failed read is tried again next time.
    if (prices.size) regionPriceLists.set(region, prices);
    return prices;
  }

  async options(c: TConnection, region: string) {
    const ec2 = await this.ec2(c, region);
    const [subnets, groups, keys] = await Promise.all([
      aws(
        "list subnets",
        () => ec2.send(new DescribeSubnetsCommand({ MaxResults: 200 })),
      ),
      aws(
        "list security groups",
        () => ec2.send(new DescribeSecurityGroupsCommand({ MaxResults: 200 })),
      ),
      aws("list key pairs", () => ec2.send(new DescribeKeyPairsCommand({}))),
    ]);
    return {
      subnets: (subnets.Subnets ?? []).map((s) => ({
        id: s.SubnetId!,
        ...(tagsOf(s).Name ? { name: tagsOf(s).Name } : {}),
        vpcId: s.VpcId!,
        zone: s.AvailabilityZone ?? "",
      })),
      securityGroups: (groups.SecurityGroups ?? []).map((g) => ({
        id: g.GroupId!,
        name: g.GroupName ?? g.GroupId!,
        vpcId: g.VpcId ?? "",
      })),
      keyPairs: (keys.KeyPairs ?? []).map((k) => k.KeyName!).sort(),
    };
  }

  /** AWS's current Ubuntu image in the region (§33.5), read from its public parameter. */
  private async ubuntuImage(
    c: TConnection,
    region: string,
    ubuntu: string,
    arch: TArch,
  ) {
    const volume = ubuntu === "22.04" ? "ebs-gp2" : "ebs-gp3";
    const name =
      `/aws/service/canonical/ubuntu/server/${ubuntu}/stable/current/${arch}/hvm/${volume}/ami-id`;
    const key = `${region}:${name}`;
    const hit = images.get(key);
    if (hit) return hit;
    const out = await aws(
      "find the Ubuntu image",
      async () =>
        new SSMClient({ region, credentials: await this.credentials(c) }).send(
          new GetParameterCommand({ Name: name }),
        ),
    );
    const id = out.Parameter!.Value!;
    images.set(key, id);
    return id;
  }

  /** Our security group in the VPC (§33.5): only the private network's UDP ports in. */
  private async securityGroup(ec2: EC2Client, vpcId: string) {
    const found = await aws("find our security group", () =>
      ec2.send(
        new DescribeSecurityGroupsCommand({
          Filters: [
            { Name: "group-name", Values: [SECURITY_GROUP] },
            { Name: "vpc-id", Values: [vpcId] },
          ],
        }),
      ));
    const existing = found.SecurityGroups?.[0]?.GroupId;
    if (existing) return existing;
    const made = await aws("make our security group", () =>
      ec2.send(
        new CreateSecurityGroupCommand({
          GroupName: SECURITY_GROUP,
          Description: "Huruf Deploy machines: the private network only",
          VpcId: vpcId,
          TagSpecifications: [{
            ResourceType: "security-group",
            Tags: [{ Key: MANAGED_TAG, Value: "true" }],
          }],
        }),
      ));
    await aws("open the private network's ports", () =>
      ec2.send(
        new AuthorizeSecurityGroupIngressCommand({
          GroupId: made.GroupId,
          IpPermissions: [{
            IpProtocol: "udp",
            FromPort: MESH_PORTS.from,
            ToPort: MESH_PORTS.to,
            IpRanges: [{ CidrIp: "0.0.0.0/0", Description: "Private network" }],
            Ipv6Ranges: [{
              CidrIpv6: "::/0",
              Description: "Private network",
            }],
          }],
        }),
      ));
    return made.GroupId!;
  }

  async launch(c: TConnection, spec: TLaunchSpec) {
    const ec2 = await this.ec2(c, spec.region);
    const imageId = spec.imageId ??
      await this.ubuntuImage(c, spec.region, spec.ubuntu, spec.arch);
    const image = await aws(
      "read the image",
      () => ec2.send(new DescribeImagesCommand({ ImageIds: [imageId] })),
    );
    const device = image.Images?.[0]?.RootDeviceName ?? "/dev/sda1";

    let vpcId: string | undefined;
    if (spec.subnetId) {
      const subnet = await aws(
        "read the subnet",
        () =>
          ec2.send(new DescribeSubnetsCommand({ SubnetIds: [spec.subnetId!] })),
      );
      vpcId = subnet.Subnets?.[0]?.VpcId;
    } else {
      const vpcs = await aws("find the default network", () =>
        ec2.send(
          new DescribeVpcsCommand({
            Filters: [{ Name: "is-default", Values: ["true"] }],
          }),
        ));
      vpcId = vpcs.Vpcs?.[0]?.VpcId;
      if (!vpcId) {
        throw Response.badRequest(
          "This region has no default network: pick a subnet",
        );
      }
    }
    const group = spec.securityGroupId ??
      await this.securityGroup(ec2, vpcId!);

    const tags = Object.entries({
      ...spec.tags,
      Name: spec.name,
      [MANAGED_TAG]: "true",
    }).map(([Key, Value]) => ({ Key, Value }));
    const out = await aws("launch the machine", () =>
      ec2.send(
        new RunInstancesCommand({
          ImageId: imageId,
          InstanceType: spec.type as _InstanceType,
          MinCount: 1,
          MaxCount: 1,
          ...(spec.keyName ? { KeyName: spec.keyName } : {}),
          ...(spec.subnetId
            ? {
              NetworkInterfaces: [{
                DeviceIndex: 0,
                SubnetId: spec.subnetId,
                AssociatePublicIpAddress: true,
                Groups: [group],
              }],
            }
            : { SecurityGroupIds: [group] }),
          BlockDeviceMappings: [{
            DeviceName: device,
            Ebs: {
              VolumeSize: spec.diskGb,
              VolumeType: "gp3",
              Encrypted: true,
              DeleteOnTermination: true,
            },
          }],
          MetadataOptions: { HttpTokens: "required", HttpEndpoint: "enabled" },
          DisableApiTermination: true,
          InstanceInitiatedShutdownBehavior: "stop",
          UserData: btoa(spec.userData),
          TagSpecifications: [
            { ResourceType: "instance", Tags: tags },
            { ResourceType: "volume", Tags: tags },
          ],
        }),
      ));
    return { instanceId: out.Instances![0].InstanceId! };
  }

  async instances(c: TConnection, region: string, ids?: string[]) {
    const ec2 = await this.ec2(c, region);
    const found: TCloudInstance[] = [];
    let NextToken: string | undefined;
    do {
      const out = await aws("list machines", () =>
        ec2.send(
          new DescribeInstancesCommand(
            ids ? { InstanceIds: ids } : {
              Filters: [{
                Name: "instance-state-name",
                Values: ["pending", "running", "stopping", "stopped"],
              }],
              MaxResults: 500,
              NextToken,
            },
          ),
        ));
      for (const r of out.Reservations ?? []) {
        for (const i of r.Instances ?? []) found.push(toInstance(i));
      }
      NextToken = ids ? undefined : out.NextToken;
    } while (NextToken && found.length < 2_000);
    return found;
  }

  private async instance(ec2: EC2Client, id: string) {
    const out = await aws(
      "read the machine",
      () => ec2.send(new DescribeInstancesCommand({ InstanceIds: [id] })),
    );
    const i = out.Reservations?.[0]?.Instances?.[0];
    if (!i) throw Response.notFound("The machine is gone from AWS");
    return i;
  }

  async power(
    c: TConnection,
    region: string,
    id: string,
    action: "start" | "stop" | "reboot",
  ) {
    const ec2 = await this.ec2(c, region);
    const ids = { InstanceIds: [id] };
    await aws(
      `${action} the machine`,
      () =>
        action === "start"
          ? ec2.send(new StartInstancesCommand(ids))
          : action === "stop"
          ? ec2.send(new StopInstancesCommand(ids))
          : ec2.send(new RebootInstancesCommand(ids)),
    );
  }

  async terminate(c: TConnection, region: string, id: string) {
    const ec2 = await this.ec2(c, region);
    await aws("turn termination protection off", () =>
      ec2.send(
        new ModifyInstanceAttributeCommand({
          InstanceId: id,
          DisableApiTermination: { Value: false },
        }),
      ));
    await aws(
      "terminate the machine",
      () => ec2.send(new TerminateInstancesCommand({ InstanceIds: [id] })),
    );
  }

  async resize(c: TConnection, region: string, id: string, type: string) {
    const ec2 = await this.ec2(c, region);
    const current = await this.instance(ec2, id);
    const next = await aws("read the new size", () =>
      ec2.send(
        new DescribeInstanceTypesCommand({
          InstanceTypes: [type as _InstanceType],
        }),
      ));
    const archOf = current.Architecture === "arm64" ? "arm64" : "x86_64";
    if (
      !next.InstanceTypes?.[0]?.ProcessorInfo?.SupportedArchitectures?.includes(
        archOf,
      )
    ) {
      throw Response.badRequest(
        `${type} doesn't run ${
          archOf === "arm64" ? "Arm" : "x86"
        } machines: pick a size of the same kind`,
      );
    }
    const wasRunning = ["running", "pending"].includes(
      current.State?.Name ?? "",
    );
    if (wasRunning) {
      await this.power(c, region, id, "stop");
    }
    // ponytail: waits in the request (up to 5 minutes); a stop that takes
    // longer leaves it stopped at the old size, and Resize can be pressed again.
    await aws("wait for the machine to stop", () =>
      waitUntilInstanceStopped(
        { client: ec2, maxWaitTime: 300 },
        { InstanceIds: [id] },
      ));
    await aws("change the size", () =>
      ec2.send(
        new ModifyInstanceAttributeCommand({
          InstanceId: id,
          InstanceType: { Value: type },
        }),
      ));
    if (wasRunning) await this.power(c, region, id, "start");
  }

  async growDisk(c: TConnection, region: string, id: string, gb: number) {
    const ec2 = await this.ec2(c, region);
    const volumeId = rootVolume(await this.instance(ec2, id));
    if (!volumeId) throw Response.badRequest("The machine has no boot disk");
    const volumes = await aws(
      "read the disk",
      () => ec2.send(new DescribeVolumesCommand({ VolumeIds: [volumeId] })),
    );
    const size = volumes.Volumes?.[0]?.Size ?? 0;
    if (gb <= size) {
      throw Response.badRequest(
        `The disk is ${size} GB: a disk can only grow`,
      );
    }
    await aws(
      "grow the disk",
      () => ec2.send(new ModifyVolumeCommand({ VolumeId: volumeId, Size: gb })),
    );
  }

  async setPowerSchedule(
    c: TConnection,
    region: string,
    instanceId: string,
    schedule?: TAccessSchedule,
    keepUntil?: Date,
  ) {
    const scheduler = new SchedulerClient({
      region,
      credentials: await this.credentials(c),
    });
    const GroupName = `huruf-${instanceId}`;

    // Replace, never patch: what's there goes first.
    const existing = await scheduler.send(
      new ListSchedulesCommand({ GroupName, MaxResults: 100 }),
    ).catch((e) => {
      if ((e as { name?: string }).name === "ResourceNotFoundException") {
        return { Schedules: [] };
      }
      throw e;
    });
    for (const s of existing.Schedules ?? []) {
      await aws("remove an old schedule", () =>
        scheduler.send(
          new DeleteScheduleCommand({ GroupName, Name: s.Name! }),
        ));
    }
    if (!schedule) {
      await scheduler.send(new DeleteScheduleGroupCommand({ Name: GroupName }))
        .catch(() => {});
      return;
    }

    await scheduler.send(new CreateScheduleGroupCommand({ Name: GroupName }))
      .catch((e) => {
        if ((e as { name?: string }).name !== "ConflictException") throw e;
      });

    const RoleArn = schedulerRole(c);
    const Input = JSON.stringify({ InstanceIds: [instanceId] });
    const target = (action: "start" | "stop") => ({
      Arn: `arn:aws:scheduler:::aws-sdk:ec2:${action}Instances`,
      RoleArn,
      Input,
    });
    const hhmm = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, "0")}${
        String(m % 60).padStart(2, "0")
      }`;
    const cron = (minute: number, days: number[]) =>
      `cron(${minute % 60} ${Math.floor(minute / 60)} ? * ${
        days.map((d) => DAY_NAMES[d]).join(",")
      } *)`;
    const keep = keepUntil && keepUntil > new Date() ? keepUntil : undefined;
    const { starts, stops } = powerEvents(schedule);

    const create = (
      Name: string,
      expression: string,
      action: "start" | "stop",
      extra: Record<string, unknown> = {},
    ) =>
      aws("save the power schedule", () =>
        scheduler.send(
          new CreateScheduleCommand({
            GroupName,
            Name,
            ScheduleExpression: expression,
            ScheduleExpressionTimezone: schedule.timezone,
            FlexibleTimeWindow: { Mode: "OFF" },
            Target: target(action),
            ...extra,
          }),
        ));
    for (const s of starts) {
      await create(`start-${hhmm(s.minute)}`, cron(s.minute, s.days), "start");
    }
    for (const s of stops) {
      await create(
        `stop-${hhmm(s.minute)}`,
        cron(s.minute, s.days),
        "stop",
        keep ? { StartDate: keep } : {},
      );
    }
    // Kept running past its window: one stop when the time is up.
    if (keep && !inSchedule(schedule, keep)) {
      await aws("save the stop after Keep running", () =>
        scheduler.send(
          new CreateScheduleCommand({
            GroupName,
            Name: "keep-stop",
            ScheduleExpression: `at(${keep.toISOString().slice(0, 19)})`,
            ScheduleExpressionTimezone: "UTC",
            FlexibleTimeWindow: { Mode: "OFF" },
            ActionAfterCompletion: "DELETE",
            Target: target("stop"),
          }),
        ));
    }
  }

  async consoleOutput(c: TConnection, region: string, id: string) {
    const ec2 = await this.ec2(c, region);
    const out = await aws(
      "read the console",
      () =>
        ec2.send(new GetConsoleOutputCommand({ InstanceId: id, Latest: true })),
    );
    const text = out.Output
      ? new TextDecoder().decode(
        Uint8Array.from(atob(out.Output), (ch) => ch.charCodeAt(0)),
      )
      : "";
    return text.slice(-16_000);
  }

  async adopt(
    c: TConnection,
    region: string,
    id: string,
    tags: Record<string, string>,
  ) {
    const ec2 = await this.ec2(c, region);
    const volume = rootVolume(await this.instance(ec2, id));
    await aws("tag the machine", () =>
      ec2.send(
        new CreateTagsCommand({
          Resources: volume ? [id, volume] : [id],
          Tags: Object.entries({ ...tags, [MANAGED_TAG]: "true" }).map((
            [Key, Value],
          ) => ({ Key, Value })),
        }),
      ));
  }

  async remoteInstall(
    c: TConnection,
    region: string,
    id: string,
    script: string,
  ) {
    const ssm = new SSMClient({
      region,
      credentials: await this.credentials(c),
    });
    const info = await aws("ask SSM about the machine", () =>
      ssm.send(
        new DescribeInstanceInformationCommand({
          Filters: [{ Key: "InstanceIds", Values: [id] }],
        }),
      ));
    if (info.InstanceInformationList?.[0]?.PingStatus !== "Online") {
      throw Response.badRequest(
        "SSM can't reach this machine (it needs the SSM agent and an instance profile that allows it): install with the command or over SSH",
      );
    }
    await aws("start the installer through SSM", () =>
      ssm.send(
        new SendCommandCommand({
          InstanceIds: [id],
          DocumentName: "AWS-RunShellScript",
          Comment: "Huruf Deploy agent",
          TimeoutSeconds: 900,
          Parameters: { commands: [script] },
        }),
      ));
  }
}
