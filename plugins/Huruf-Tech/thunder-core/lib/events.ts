import { ObjectId } from "mongodb";
import { Logger } from "@/core/utils/logger.ts";

/**
 * What a deletion event carries. Deliberately small: a listener that needs
 * more reads the deletion record by `request`.
 */
export type TDeletionEvent = {
  kind: "user" | "tenant";
  /** The user or tenant being deleted. */
  target: ObjectId;
  /** The deletion record's id. */
  request: ObjectId;
  /** Who asked. Absent when the actor was the system. */
  actor?: ObjectId;
  actorType: "self" | "admin" | "system";
  reason?: string;
  /** Only on `*.deletion.failed`. */
  error?: string;
};

export type TEmailChangedEvent = {
  user: ObjectId;
  email: string;
  previousEmail?: string;
  /** `self` when the person changed it themselves, `admin` when set for them. */
  actorType: "self" | "admin";
};

/**
 * Every event this plugin emits. Extend it from a host project with
 * declaration merging if you want your own names type-checked here:
 *
 * ```typescript
 * declare module "@/plugins/Huruf-Tech/thunder-core/lib/events.ts" {
 *   interface TEventPayloads {
 *     "invoice.issued": { invoice: ObjectId };
 *   }
 * }
 * ```
 */
export interface TEventPayloads extends TCoreEventPayloads {}

type TCoreEventPayloads = {
  "user.deletion.requested": TDeletionEvent;
  "user.deletion.restored": TDeletionEvent;
  "user.deletion.completed": TDeletionEvent;
  "user.deletion.failed": TDeletionEvent;
  "tenant.deletion.requested": TDeletionEvent;
  "tenant.deletion.restored": TDeletionEvent;
  "tenant.deletion.completed": TDeletionEvent;
  "tenant.deletion.failed": TDeletionEvent;
  "user.email.changed": TEmailChangedEvent;
};

export type TEventName = keyof TEventPayloads;

export type TEventListener<K extends TEventName> = (
  payload: TEventPayloads[K],
) => void | Promise<void>;

const listeners = new Map<string, Set<TEventListener<TEventName>>>();

/**
 * Fire-and-forget notifications, for code that only needs to know something
 * happened. **Not** an extension point for work that has to succeed: a
 * listener that throws is logged and ignored, and nothing is rolled back or
 * retried. Use `registerDeletionHandler` (`lib/deletion.ts`) for that.
 *
 * Listeners are awaited in registration order, so a slow listener slows the
 * request that emitted the event. Hand long work to your own queue.
 */
export class Events {
  static on<K extends TEventName>(name: K, listener: TEventListener<K>) {
    let set = listeners.get(name);

    if (!set) listeners.set(name, set = new Set());

    set.add(listener as TEventListener<TEventName>);

    return () => this.off(name, listener);
  }

  static off<K extends TEventName>(name: K, listener: TEventListener<K>) {
    listeners.get(name)?.delete(listener as TEventListener<TEventName>);
  }

  /** Test helper. Drops every listener, or just one event's. */
  static clear(name?: TEventName) {
    if (name) listeners.delete(name);
    else listeners.clear();
  }

  static async emit<K extends TEventName>(
    name: K,
    payload: TEventPayloads[K],
  ) {
    for (const listener of listeners.get(name) ?? []) {
      try {
        await listener(payload);
      } catch (error) {
        // A listener is a bystander. Letting it break the deletion (or the
        // request that triggered it) would make subscribing a liability.
        Logger.error(`Event listener for '${name}' failed:`, error);
      }
    }
  }
}
