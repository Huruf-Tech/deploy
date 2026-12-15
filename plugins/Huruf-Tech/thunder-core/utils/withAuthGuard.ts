import { ObjectId, WithId } from "mongodb";
import z from "zod";
import { cache } from "@/core/utils/cache.ts";
import { Env } from "@/core/utils/env.ts";

import { withTenant } from "./withTenant.ts";
import { withAuthSession } from "./withAuthSession.ts";
import { withCachedOnRequest } from "./withCachedOnRequest.ts";
import { accessControlModel } from "../schemas/accessControl.ts";
import {
  accessControlPolicyModel,
  accessControlPolicySchema,
} from "../schemas/accessControlPolicy.ts";
import { isUserBanned, userModel } from "../schemas/user.ts";

/** Resolved, but permitted nothing. */
const denied = (role: string): TAuthGuard => ({
  role,
  subRoles: [],
  policies: [],
  allow: () => false,
});

export type TPermitFunction = (scope: string, action?: string) => boolean;

export type TAuthGuard = {
  role: string;
  subRoles: string[];
  policies: WithId<z.output<typeof accessControlPolicySchema>>[];
  allow: TPermitFunction;
};

export type TWithAuthGuard = (req: Request) => Promise<TAuthGuard>;

const getACS = cache(async () => {
  const acs = await accessControlModel.find().toArray();

  const policyIds = new Set<string>();

  acs.forEach((ac) => {
    ac.policies.forEach((policyId) => policyIds.add(policyId.toString()));
  });

  const policies = await accessControlPolicyModel.find({
    _id: {
      $in: Array.from(policyIds).map((id) => new ObjectId(id)),
    },
  }).toArray();

  const policyByName = new Map<
    string,
    WithId<z.output<typeof accessControlPolicySchema>>
  >();
  const policyById = new Map<
    string,
    WithId<z.output<typeof accessControlPolicySchema>>
  >();

  policies.forEach((policy) => {
    policyByName.set(policy.name, policy);
    policyById.set(policy._id.toString(), policy);
  });

  return {
    acs: acs.map((ac) => ({
      ...ac,
      policies: ac.policies.map((policyId) =>
        policyById.get(policyId.toString())!
      )
        .filter(Boolean),
    })),
    policyById,
    policyByName,
  };
}, 30000);

/**
 * The roles a given role is allowed to delegate.
 *
 * Reads the same cached snapshot `withAuthGuard` resolves against, so a check
 * written against this cannot disagree with what the guard decides on the next
 * request — which is the whole point of having it: a role saved on a
 * membership that the guard will not accept leaves a member who is denied
 * everything, silently.
 */
export const subRolesOf = async (role?: string) => {
  if (!role) return [];

  const { acs } = await getACS();

  return acs.find((ac) => ac.role === role)?.subRoles ?? [];
};

const _withAuthGuard: TWithAuthGuard = async (req) => {
  let role = "guest";
  let childRole: string | undefined;
  let policyNames: string[] | undefined;

  const auth = await withAuthSession(req, true);

  getChildRole: if (auth) {
    role = auth.user.role;
    policyNames = auth.scopes;

    const tenant = await withTenant(req, true);

    if (!tenant) break getChildRole;

    rbacCascade: if (tenant.getParentMember) {
      if (await Env.enabled("RBAC_NO_CASCADE")) {
        role = tenant.owner.role;
        childRole = tenant.member.role;

        break rbacCascade;
      }

      const parentMember = await tenant.getParentMember();

      // A banned inviter lends nothing. `withTenant` already closes a banned
      // *owner's* tenant, but an inviter part-way down the chain kept handing
      // their role to everyone they invited, so a ban was still routable
      // around one level in. Denying is the only safe answer here: falling
      // back to `tenant.owner.role` would hand the invitee a *higher* role
      // than the ban took away.
      if (parentMember) {
        const parent = await userModel.findOne({ _id: parentMember.user }, {
          projection: { banned: 1, banExpires: 1 },
        });

        if (!parent || isUserBanned(parent)) {
          return denied(tenant.member.role ?? role);
        }
      }

      role = parentMember?.role ?? tenant.owner.role;
      childRole = tenant.member.role;
    }
  }

  const { acs, policyById, policyByName } = await getACS();

  // RBAC cascade hardening (request time): an invited member only inherits a
  // role its parent is actually allowed to delegate. A `childRole` that is not
  // one of the parent role's subRoles is refused outright. This catches three
  // things the write-time guards cannot reach because the value is already
  // stored on the membership:
  //   - a privilege-bearing role such as `admin`/`root` (a member must never
  //     resolve to root through the cascade — that role comes from the global
  //     user role, never a tenant membership);
  //   - an arbitrary string, which would otherwise match no AC and silently
  //     fall through to the parent's own policies;
  //   - a legacy/tampered value left over from before the write-time guards.
  if (childRole !== undefined) {
    const parentSubRoles = acs.find((ac) => ac.role === role)?.subRoles ?? [];
    const childAc = acs.find((ac) => ac.role === childRole);
    const childGrantsRoot = !!childAc?.policies.some((policy) =>
      policy.name === "root" || policy.permissions.includes("*")
    );

    if (!parentSubRoles.includes(childRole) || childGrantsRoot) {
      return denied(childRole);
    }
  }

  const acForRoles = acs.filter((ac) => [role, childRole].includes(ac.role));
  const acForIntersection = acForRoles.length > 1
    ? acForRoles.filter((ac) => !ac.skipIntersection)
    : acForRoles;

  const policyIds = acForIntersection.reduce<
    undefined | Set<string>
  >((source, ac) => {
    const target = new Set(ac.policies.map((policy) => policy._id.toString()));

    if (!source) return target;

    return source.intersection(target);
  }, undefined);

  const resolvedRole = childRole ?? role;

  if (!policyIds?.size) return denied(resolvedRole);

  const targetPolicies = Array.from(policyIds).map((id) => policyById.get(id)!);
  const hasRootPolicy = targetPolicies.some((policy) => policy.name === "root");
  const limitPolicies = policyNames && !policyNames.includes("*") &&
    !policyNames.includes("full_access");

  const policies = limitPolicies
    ? hasRootPolicy
      ? (policyNames ?? []).map((name) => policyByName.get(name)).filter((
        policy,
      ) => policy !== undefined)
      : targetPolicies.filter((policy) => policyNames?.includes(policy.name))
    : targetPolicies;

  return {
    role: resolvedRole,
    subRoles: acs.find((ac) => ac.role === resolvedRole)?.subRoles ?? [],
    policies,
    allow(scope, action) {
      return policies.some((policy) =>
        policy.permissions.includes("*") ||
        policy.permissions.includes(`${scope}.${action}`) ||
        policy.permissions.includes(scope)
      );
    },
  };
};

export const withAuthGuard: TWithAuthGuard = (req) => {
  return withCachedOnRequest(req, "authGuard", _withAuthGuard);
};
