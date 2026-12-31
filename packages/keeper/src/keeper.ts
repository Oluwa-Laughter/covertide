// Runs the checks that are due on CoverPlans, once, then exits. Reads public data only and never decrypts anything.
// Logs only plan numbers, transaction links and errors.
//
//   DRY_RUN=1 node src/keeper.ts   prints what it would do, sends nothing and needs no key
//   KEEPER_KEY=0x... node src/keeper.ts
import { coverPlansAbi } from "@covertide/shared/abi";
import { BSC_TESTNET_ID, COVER_PLANS } from "@covertide/shared/addresses";
import { BaseError, createPublicClient, encodeFunctionData, http, keccak256, parseEther, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { duePlans, inGroups, type Plan, sendable } from "./plans.ts";

const DRY_RUN = process.env.DRY_RUN === "1";
const RPC = process.env.RPC_URL || "https://bsc-testnet-rpc.publicnode.com";
const MIN_BALANCE = parseEther("0.002");
const GAS_PRICE = parseGwei("0.1");
const RECEIPT_TIMEOUT = 120_000;

const contract = { address: COVER_PLANS, abi: coverPlansAbi } as const;
const client = createPublicClient({ chain: bscTestnet, transport: http(RPC, { timeout: 20_000, retryCount: 5 }) });
// Never repeats a request, so a transaction is handed over once.
const sender = createPublicClient({ chain: bscTestnet, transport: http(RPC, { timeout: 30_000, retryCount: 0 }) });

/** An error whose message is ours and safe to print. */
class Stop extends Error {}

const list = (ids: bigint[]) => `${ids.length === 1 ? "plan" : "plans"} ${ids.join(", ")}`;
// viem's full messages repeat the request and the RPC address, so print only the short one.
const reason = (error: unknown) =>
  error instanceof BaseError ? error.shortMessage : error instanceof Stop ? error.message : "Unexpected error";

function loadAccount() {
  const key = process.env.KEEPER_KEY?.trim();
  if (!key) throw new Stop("KEEPER_KEY is not set. See packages/keeper/README.md, or use DRY_RUN=1");
  try {
    return privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as `0x${string}`);
  } catch {
    throw new Stop("KEEPER_KEY is not a valid private key"); // the original error could repeat the key
  }
}

async function readPlans(): Promise<{ plans: Plan[]; now: bigint }> {
  const { timestamp: now } = await client.getBlock();
  const count = await client.readContract({ ...contract, functionName: "planCount" });
  const ids = Array.from({ length: Number(count) }, (_, i) => BigInt(i + 1));
  const infos = await client.multicall({
    contracts: ids.map((id) => ({ ...contract, functionName: "planInfo" as const, args: [id] as const })),
    allowFailure: false,
  });
  return { now, plans: infos.map(([, , status, nextCheck], i) => ({ id: ids[i], status, nextCheck })) };
}

async function main() {
  const account = DRY_RUN ? undefined : loadAccount();
  if ((await client.getChainId()) !== BSC_TESTNET_ID) throw new Stop("The RPC is not BSC testnet");
  if (account && (await client.getBalance(account)) < MIN_BALANCE) {
    throw new Stop(`The keeper wallet ${account.address} has less than 0.002 tBNB. Send it some`);
  }

  const { plans, now } = await readPlans();
  const due = duePlans(plans, now);
  console.log(due.length ? `Due: ${list(due)}` : "Nothing is due");
  if (!due.length) return;

  // Counted here because a public node can be a few blocks behind and hand out the same number twice.
  let nonce = account ? await client.getTransactionCount({ ...account, blockTag: "pending" }) : 0;

  const simulate = async (ids: bigint[]) => {
    const request = { ...contract, functionName: "checkMany", args: [ids], account } as const;
    return (await client.simulateContract(request)).result;
  };
  const onFailure = (ids: bigint[], error: unknown) => {
    console.error(`Simulation failed for ${list(ids)}: ${reason(error)}`);
    process.exitCode = 1;
  };

  for await (const ids of sendable(inGroups(due), simulate, onFailure)) {
    if (!account) {
      console.log(`Dry run: would check ${list(ids)}`);
      continue;
    }
    const data = encodeFunctionData({ ...contract, functionName: "checkMany", args: [ids] });
    // Twice the estimate, because a plan whose period ends before the block is mined costs more.
    const gas = 2n * (await client.estimateGas({ account, to: COVER_PLANS, data }));
    const serializedTransaction = await account.signTransaction({
      type: "legacy",
      chainId: BSC_TESTNET_ID,
      to: COVER_PLANS,
      data,
      gas,
      gasPrice: GAS_PRICE,
      nonce: nonce++,
    });
    // The link is known before sending, so it is printed even if the connection drops half-way.
    const hash = keccak256(serializedTransaction);
    console.log(`Sending ${list(ids)}: https://testnet.bscscan.com/tx/${hash}`);
    try {
      await sender.sendRawTransaction({ serializedTransaction });
    } catch (error) {
      throw new Stop(`Sending failed, and it may still have gone out. Stopping without resending. ${reason(error)}`);
    }
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT }).catch(() => undefined);
    if (!receipt) throw new Stop("No receipt in time. Stopping without resending. Look at the link above");
    if (receipt.status !== "success") {
      console.error(`Reverted: ${list(ids)}`);
      process.exitCode = 1;
    } else {
      console.log(`Mined: ${list(ids)}`);
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(`Stopped: ${reason(error)}`);
  process.exitCode = 1;
}
