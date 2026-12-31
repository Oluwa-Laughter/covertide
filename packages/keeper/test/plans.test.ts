import assert from "node:assert/strict";
import { test } from "node:test";
import { duePlans, inGroups, type Plan, sendable } from "../src/plans.ts";

const NOW = 1_000_000n;
const [INVITED, ACTIVE, CLOSED, CANCELLED] = [1, 2, 3, 4];
const plan = (id: number, status = ACTIVE, nextCheck = NOW - 1n): Plan => ({ id: BigInt(id), status, nextCheck });
const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => BigInt(from + i));

/** Collects what would be sent and what was reported, with some plans failing or already checked. */
async function run(groups: bigint[][], { bad = [] as bigint[], done = [] as bigint[] } = {}) {
  const sent: bigint[][] = [];
  const failed: bigint[][] = [];
  const simulate = async (group: bigint[]) => {
    if (group.some((id) => bad.includes(id))) throw new Error("reverted");
    return BigInt(group.filter((id) => !done.includes(id)).length);
  };
  for await (const group of sendable(groups, simulate, (group) => failed.push(group))) sent.push(group);
  return { sent, failed };
}

test("none due", async () => {
  assert.deepEqual(duePlans([], NOW), []);
  assert.deepEqual(duePlans([plan(1, ACTIVE, NOW + 1n), plan(2, ACTIVE, NOW + 600n)], NOW), []);
  assert.deepEqual(inGroups([]), []);
  assert.deepEqual(await run([]), { sent: [], failed: [] });
});

test("due from the exact second, not one before", () => {
  assert.deepEqual(duePlans([plan(1, ACTIVE, NOW), plan(2, ACTIVE, NOW + 1n)], NOW), [1n]);
});

test("closed, cancelled, invited and missing plans are never due", () => {
  const plans = [plan(1, CLOSED), plan(2, INVITED, 0n), plan(3), plan(4, CANCELLED, 0n), plan(5, 0, 0n)];
  assert.deepEqual(duePlans(plans, NOW), [3n]);
});

test("11 due makes a group of ten and a group of one", async () => {
  const groups = inGroups(duePlans(ids(1, 11).map((id) => plan(Number(id))), NOW));
  assert.deepEqual(groups, [ids(1, 10), [11n]]);
  assert.deepEqual(await run(groups), { sent: groups, failed: [] });
});

test("one failing plan does not block its group or the next one", async () => {
  const { sent, failed } = await run(inGroups(ids(1, 12)), { bad: [4n] });
  assert.deepEqual(sent, [...[1n, 2n, 3n, 5n, 6n, 7n, 8n, 9n, 10n].map((id) => [id]), [11n, 12n]]);
  assert.deepEqual(failed, [ids(1, 10), [4n]]);
});

test("a failing plan on its own is reported once", async () => {
  assert.deepEqual(await run([[7n]], { bad: [7n] }), { sent: [], failed: [[7n]] });
});

test("a group that someone else already checked is not sent", async () => {
  assert.deepEqual((await run([[1n, 2n], [3n, 4n]], { done: [1n, 2n, 3n] })).sent, [[3n, 4n]]);
});
