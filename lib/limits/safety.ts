import { readFlagSetting, readNumberSetting } from "@/lib/core/settings.ts";

/** Platform safety limits (PLAN §20.3 B). Admin-only, stored in `envs`; never set them in `.env`. */
export const SAFETY_LIMITS = {
  SAFETY_TENANTS_OWNED_PER_USER: 3,
  SAFETY_PENDING_SERVERS_PER_TENANT: 5,
  SAFETY_HELLO_PER_IP_PER_MIN: 10,
  SAFETY_SSH_BOOTSTRAPS_PER_TENANT_PER_HOUR: 10,
  SAFETY_MIN_POLL_INTERVAL_MS: 100,
  /**
   * An agent's event batch: up to 64 events, a chunk's data up to 64 KB. A
   * refused batch is sent again forever and holds back the agent's every
   * later event (builds hang, streams stay empty), so this fits the largest
   * one. Agents from 0.1.31 keep their batches under 192 KB themselves.
   */
  SAFETY_EVENT_BATCH_MAX_KB: 4_608,
  SAFETY_STREAM_BYTES_PER_SEC: 64 * 1024,
  SAFETY_PENDING_COMMANDS_PER_SERVER: 100,
  SAFETY_API_REQUESTS_PER_USER_PER_MIN: 600,
  SAFETY_TERMINAL_IDLE_MIN: 15,
  SAFETY_TERMINAL_MAX_HOURS: 4,
  SAFETY_STREAM_IDLE_SEC: 30,
  ALERT_AGENT_OFFLINE_GRACE_SEC: 20,
  PLAN_OVERLIMIT_GRACE_DAYS: 3,
  /** Cloud machines (PLAN §33.5). */
  SAFETY_CLOUD_LAUNCHES_PER_USER_PER_DAY: 20,
  SAFETY_CLOUD_CONNECTIONS_PER_USER: 10,
  /** Audit entries per workspace an hour before its writes fold too (PLAN §35.5). */
  SAFETY_AUDIT_PER_TENANT_PER_HOUR: 2_000,
};

export const safetyLimit = (key: keyof typeof SAFETY_LIMITS) =>
  readNumberSetting(key, SAFETY_LIMITS[key]);

/** Safety flags; all off by default. */
export const safetyFlag = (
  key: "SAFETY_ALLOW_UNVERIFIED_EMAIL" | "SAFETY_SSH_ALLOW_PRIVATE_TARGETS",
) => readFlagSetting(key);
