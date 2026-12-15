import useSWR from "swr";
import { getAssignableRoles } from "@/lib/api";

/**
 * The roles each member of a workspace may be set to, keyed by member id.
 *
 * Per row, not per viewer — see `useMyPolicies`, whose `subRoles` is the
 * caller's own set and therefore the right list only for the people the caller
 * invited themselves. Re-fetch after a role changes: re-roling somebody
 * changes what *their* invitees may be set to.
 */
export function useAssignableRoles(tenantId?: string | null) {
  const { data, error, isLoading, mutate } = useSWR(
    tenantId ? ["assignableRoles", tenantId] : null,
    ([, tenant]) => getAssignableRoles(tenant),
  );

  return {
    isLoading,
    error: (error as Error | undefined) ?? null,
    rolesByMember: data ?? {},
    mutate,
  };
}
