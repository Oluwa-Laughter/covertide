// Which plans to check, and in what groups. Uses only public plan data: a plan is checked because it is due.

/** `CoverPlans.Status.Active`. */
export const ACTIVE = 2;
/** Zama limits the encrypted work in one transaction. The contract tests prove that ten checks fit. */
export const GROUP_SIZE = 10;

export type Plan = { id: bigint; status: number; nextCheck: bigint };

/** `now` is the latest block's time. The contract accepts a check from the exact second it is due. */
export function duePlans(plans: Plan[], now: bigint): bigint[] {
  return plans.filter((p) => p.status === ACTIVE && p.nextCheck <= now).map((p) => p.id);
}

export function inGroups(ids: bigint[], size = GROUP_SIZE): bigint[][] {
  const groups: bigint[][] = [];
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  return groups;
}

/**
 * Yields the groups worth sending, each simulated just before it is needed. `simulate` returns how many plans would be
 * checked. If a group fails, its plans are tried one at a time, so a bad plan is reported and the others still run.
 */
export async function* sendable(
  groups: bigint[][],
  simulate: (ids: bigint[]) => Promise<bigint>,
  onFailure: (ids: bigint[], error: unknown) => void,
): AsyncGenerator<bigint[]> {
  for (const ids of groups) {
    let checked: bigint;
    try {
      checked = await simulate(ids);
    } catch (error) {
      onFailure(ids, error);
      if (ids.length > 1) yield* sendable(inGroups(ids, 1), simulate, onFailure);
      continue;
    }
    // Zero means someone else checked them first. The contract would skip them all, so save the gas.
    if (checked > 0n) yield ids;
  }
}
