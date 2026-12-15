import z from "zod";
import { ClientSession, ObjectId, WithId } from "mongodb";
import { mongodb } from "@/database.ts";
import {
  tenantInputSchema,
  tenantModel,
  tenantSchema,
} from "@/schemas/tenant.ts";
import {
  tenantMemberModel,
  tenantMemberSchema,
} from "@/schemas/tenantMember.ts";
import { userSchema } from "@/schemas/user.ts";

/** What the creation gate is told about the tenant about to be created. */
export type TTenantCreateRequest = {
  /** The authenticated user creating the tenant; they become its owner. */
  user: WithId<z.infer<typeof userSchema>>;

  /** The validated creation input. */
  input: z.infer<typeof tenantInputSchema>;

  /**
   * How many tenants this user has already created.
   *
   * Lazy and memoized for the call, so a gate that decides on something else
   * (a plan flag, a feature switch) costs no query.
   */
  getOwnedCount: () => Promise<number>;

  /** The request, when the creation came from one. */
  req?: Request;
};

export type TTenantCreateOptions = {
  input: z.infer<typeof tenantInputSchema>;

  /** Becomes the tenant's `createdBy` and its owner member. */
  user: WithId<z.infer<typeof userSchema>>;

  /** Passed through to {@link Tenant.beforeCreate}. */
  req?: Request;

  /**
   * Join an existing transaction, to create a tenant atomically with your own
   * writes. Note that {@link Tenant.beforeCreate} then runs inside it, so keep
   * the gate cheap or create without a session.
   */
  databaseSession?: ClientSession;
};

/**
 * Everything that reads or writes tenant records goes through here.
 *
 * Use these methods rather than touching `tenantModel` directly: creation has
 * to make an owner member in the same transaction, deletion has to take the
 * memberships with it, and the creation gate has to run. Reaching for the
 * model skips all three.
 *
 * `utils/withTenant.ts` is the exception and stays separate: it resolves the
 * active tenant for a request from the `X-TENANT-ID` header, which is a
 * request concern rather than a data operation.
 */
export class Tenant {
  /**
   * Optional gate on tenant creation. Without one, a user holding the
   * `tenants.create` permission can create unlimited tenants — RBAC answers
   * "may you create tenants at all", not "how many".
   *
   * Set it once at boot; it is global to the process:
   *
   * ```typescript
   * import { Tenant } from "@/plugins/Huruf-Tech/thunder-core/lib/tenant.ts";
   *
   * Tenant.beforeCreate = async ({ user, getOwnedCount }) => {
   *   const limit = await companyLimitFor(user);
   *
   *   if (await getOwnedCount() >= limit) {
   *     throw Response.forbidden(
   *       `Your plan allows ${limit} companies. Upgrade to add more.`,
   *     );
   *   }
   * };
   * ```
   *
   * Return `false` to reject with a generic message, or throw your own
   * `Response`/`Error` to say why — a quota is worth explaining, so throwing
   * is usually what you want.
   */
  static beforeCreate?: (
    request: TTenantCreateRequest,
  ) => boolean | void | Promise<boolean | void>;

  /**
   * Creates a tenant and its owner membership atomically.
   *
   * Runs {@link Tenant.beforeCreate} first, outside the transaction unless a
   * `databaseSession` was passed, so a gate may do network I/O. A rejection
   * writes nothing.
   *
   * @throws if the gate rejects, with its error or a generic one for `false`.
   */
  static async create(opts: TTenantCreateOptions) {
    let ownedCount: Promise<number> | undefined;

    const allowed = await Tenant.beforeCreate?.({
      user: opts.user,
      input: opts.input,
      req: opts.req,
      getOwnedCount: () =>
        ownedCount ??= tenantModel.countDocuments({
          createdBy: opts.user._id,
        }),
    });

    if (allowed === false) {
      throw new Error("You are not allowed to create another tenant!");
    }

    const exec = async (session: ClientSession) => {
      const { insertedId: tenantId } = await tenantModel.insertOne(
        tenantSchema.strictParse({
          ...opts.input,
          createdBy: opts.user._id,
        }),
        { session },
      );

      const { insertedId: memberId } = await tenantMemberModel.insertOne(
        tenantMemberSchema.strictParse({
          tenant: tenantId,
          user: opts.user._id,
          // Denormalised the same way an accepted invite denormalises the
          // invitee's, so a members list can name everybody without joining
          // `users`. Without it the owner's own row was the only one with
          // nobody's name on it.
          email: opts.user.email,
          isOwner: true,
          createdBy: opts.user._id,
        }),
        { session },
      );

      return { tenantId, memberId };
    };

    if (opts.databaseSession) return await exec(opts.databaseSession);

    return await mongodb.withSession((_) => _.withTransaction(exec));
  }

  /**
   * Updates a tenant's own fields.
   *
   * Pass `createdBy` to scope the update to its creator — the HTTP route does,
   * so one user cannot rename another's tenant.
   */
  static async update(opts: {
    tenant: ObjectId;
    input: Partial<z.infer<typeof tenantInputSchema>>;
    createdBy?: ObjectId;
    databaseSession?: ClientSession;
  }) {
    return await tenantModel.updateOne(
      {
        _id: opts.tenant,
        ...(opts.createdBy ? { createdBy: opts.createdBy } : {}),
      },
      {
        $set: {
          ...opts.input,
          updatedAt: new Date(),
        },
      },
      { session: opts.databaseSession },
    );
  }

  /**
   * Removes everyone below a member: the people they invited, the people
   * *those* invited, and so on to the bottom of the tree.
   *
   * It has to cascade. An invitee's effective role comes from their inviter
   * through the RBAC cascade in `utils/withAuthGuard.ts`, so a member left
   * behind by their inviter's removal keeps operating on a role delegated by
   * somebody who is no longer in the tenant — and nobody below the owner can
   * even see them to clean up, because a member only lists their own invitees.
   *
   * `user` is the removed member's **user** id, because that is what their
   * invitees carry as `createdBy`. Pass a `databaseSession` to make this
   * atomic with the removal itself; the HTTP route does.
   *
   * Returns how many memberships went.
   */
  static async removeInvitees(opts: {
    tenant: ObjectId;
    user: ObjectId;
    databaseSession?: ClientSession;
  }) {
    const seen = new Set<string>();
    const ids: ObjectId[] = [];

    // One query per level of the tree, rather than one per member.
    let frontier = [opts.user];

    while (frontier.length) {
      const children = await tenantMemberModel.find({
        tenant: opts.tenant,
        createdBy: { $in: frontier },
      }, {
        session: opts.databaseSession,
        projection: { user: 1 },
      }).toArray();

      frontier = [];

      for (const child of children) {
        // Self-referencing (an owner) and mutual invites would otherwise loop.
        if (seen.has(child._id.toString())) continue;

        seen.add(child._id.toString());
        ids.push(child._id);
        frontier.push(child.user);
      }
    }

    if (!ids.length) return 0;

    const { deletedCount } = await tenantMemberModel.deleteMany({
      _id: { $in: ids },
    }, { session: opts.databaseSession });

    return deletedCount;
  }

  /**
   * Deletes a tenant along with every membership pointing at it.
   *
   * The memberships have to go: one left behind refers to a tenant that no
   * longer exists, and `withTenant` then rejects the request with
   * "Tenant not found!" instead of "You are not a member of this tenant!".
   *
   * Pass `createdBy` to scope the delete to its creator. Returns the counts so
   * a caller can tell a real delete from a no-op; nothing is thrown when the
   * tenant does not match.
   */
  static async del(opts: {
    tenant: ObjectId;
    createdBy?: ObjectId;
    databaseSession?: ClientSession;
  }) {
    const exec = async (session: ClientSession) => {
      const { deletedCount } = await tenantModel.deleteOne({
        _id: opts.tenant,
        ...(opts.createdBy ? { createdBy: opts.createdBy } : {}),
      }, { session });

      // Only clear memberships if the tenant was actually ours to delete,
      // otherwise a failed delete would still strip a tenant's members.
      if (!deletedCount) return { tenants: 0, members: 0 };

      const { deletedCount: members } = await tenantMemberModel.deleteMany({
        tenant: opts.tenant,
      }, { session });

      return { tenants: deletedCount, members };
    };

    if (opts.databaseSession) return await exec(opts.databaseSession);

    return await mongodb.withSession((_) => _.withTransaction(exec));
  }
}
