import type { WithId } from "mongodb";
import type {
  TCloudConnection,
  TCloudProvider,
} from "@/schemas/infrastructure/cloud.ts";
import type { TAccessSchedule } from "@/schemas/security/access.ts";

/**
 * One cloud (PLAN §33.2, §23.3): every provider is a class behind this
 * interface, so adding Hetzner means adding a class, never branching. The
 * dashboard offers only what `capabilities` says the cloud can do.
 */

export type TArch = "amd64" | "arm64";
export type TConnection = WithId<TCloudConnection>;

export type TCloudCapabilities = {
  /** Stopping saves money there, and something in the cloud can start it again. */
  powerSchedules: boolean;
  resize: boolean;
  growDisk: boolean;
  /** List the account's machines to link them (§33.7). */
  import: boolean;
  /** Install the agent on a linked machine without SSH (AWS: SSM). */
  remoteInstall: boolean;
  consoleOutput: boolean;
};

export type TCloudSize = {
  type: string;
  vcpu: number;
  memMb: number;
  arch: TArch;
  /** On-demand, 730 hours; absent when the price list doesn't say. */
  monthlyUsd?: number;
  /** An older generation AWS still offers (t2, m4…). */
  previousGeneration?: boolean;
  /** GPU sizes (g, p families). */
  gpus?: number;
};

export type TInstanceState =
  | "pending"
  | "running"
  | "stopping"
  | "stopped"
  | "shutting-down"
  | "terminated";

export type TCloudInstance = {
  id: string;
  name?: string;
  type: string;
  state: TInstanceState;
  arch: TArch;
  publicIp?: string;
  privateIp?: string;
  launchedAt?: Date;
  /** Tagged as ours: our role may change it. */
  managed: boolean;
};

export type TCloudOptions = {
  subnets: { id: string; name?: string; vpcId: string; zone: string }[];
  securityGroups: { id: string; name: string; vpcId: string }[];
  keyPairs: string[];
};

export type TLaunchSpec = {
  region: string;
  type: string;
  arch: TArch;
  diskGb: number;
  name: string;
  ubuntu: "24.04" | "22.04";
  imageId?: string;
  subnetId?: string;
  securityGroupId?: string;
  keyName?: string;
  tags: Record<string, string>;
  /** Runs once at first boot: our installer with a one-time join token. */
  userData: string;
};

export interface CloudProvider {
  readonly capabilities: TCloudCapabilities;
  /** Signs in; the account it reached. */
  verify(c: TConnection): Promise<{ accountId: string }>;
  regions(c: TConnection): Promise<string[]>;
  sizes(c: TConnection, region: string, arch: TArch): Promise<TCloudSize[]>;
  options(c: TConnection, region: string): Promise<TCloudOptions>;
  launch(c: TConnection, spec: TLaunchSpec): Promise<{ instanceId: string }>;
  /** The given machines, or every machine in the region that isn't terminated. */
  instances(
    c: TConnection,
    region: string,
    ids?: string[],
  ): Promise<TCloudInstance[]>;
  power(
    c: TConnection,
    region: string,
    id: string,
    action: "start" | "stop" | "reboot",
  ): Promise<void>;
  terminate(c: TConnection, region: string, id: string): Promise<void>;
  /** Stops it if needed, changes the type, starts it again if it ran. */
  resize(
    c: TConnection,
    region: string,
    id: string,
    type: string,
  ): Promise<void>;
  /** Grows its boot disk; the file system follows at the next boot. */
  growDisk(
    c: TConnection,
    region: string,
    id: string,
    gb: number,
  ): Promise<void>;
  /** Replaces a machine's power schedule in the cloud; none removes it. */
  setPowerSchedule(
    c: TConnection,
    region: string,
    instanceId: string,
    schedule?: TAccessSchedule,
    keepUntil?: Date,
  ): Promise<void>;
  consoleOutput(c: TConnection, region: string, id: string): Promise<string>;
  /** Tags an existing machine as ours, so our role may manage it. */
  adopt(
    c: TConnection,
    region: string,
    id: string,
    tags: Record<string, string>,
  ): Promise<void>;
  /** Runs a script on a linked machine without SSH. */
  remoteInstall(
    c: TConnection,
    region: string,
    id: string,
    script: string,
  ): Promise<void>;
}

const registry = new Map<TCloudProvider, CloudProvider>();

/** Each provider registers itself once (lib/cloud/providers.ts). */
export function registerCloudProvider(kind: TCloudProvider, p: CloudProvider) {
  registry.set(kind, p);
}

export function cloudProvider(kind: TCloudProvider): CloudProvider {
  const p = registry.get(kind);
  if (!p) throw new Error(`No cloud provider for ${kind}`);
  return p;
}

/** Tags every machine we launch or link carries (the role's rules key on the first). */
export const MANAGED_TAG = "huruf-deploy:managed";
