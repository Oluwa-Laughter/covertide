import { coverPlansAbi } from "@covertide/shared";
import { isAddressEqual, parseEther, parseEventLogs, type Address, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import { PLANS, TOKEN, USDC } from "./chain";
import { Plain } from "./errors";
import type { Step, Tools } from "./run";
import { tokenAbi, usdcAbi } from "./token-abi";

export const GAS_GIFT = parseEther("0.002"); // dozens of actions on testnet
const plans = { address: PLANS, abi: coverPlansAbi } as const;

/** Lets one of our contracts move the caller's own money, for one hour. */
export function allowSteps(client: PublicClient, me: Address, spender: Address): Step {
  return {
    label: "Allow Covertide to move your test dollars for one hour",
    run: async ({ send }) => {
      const allowed = await client.readContract({ address: TOKEN, abi: tokenAbi, functionName: "isOperator", args: [me, spender] });
      if (!allowed) await send({ address: TOKEN, abi: tokenAbi, functionName: "setOperator", args: [spender, Math.floor(Date.now() / 1000) + 3600] });
    },
  };
}

/** ERC-7984 moves nothing instead of failing when a wallet is short, so read what really moved. */
async function confirmMoved(receipt: TransactionReceipt, from: Address, read: Tools["read"]) {
  const log = parseEventLogs({ abi: tokenAbi, logs: receipt.logs, eventName: "ConfidentialTransfer" }).find(
    ({ address, args }) => isAddressEqual(address, TOKEN) && isAddressEqual(args.from, from) && isAddressEqual(args.to, PLANS),
  );
  if (!log || (await read(TOKEN, log.args.amount)) === 0n)
    throw new Plain("No money moved, because your wallet didn't have enough private dollars. The transaction went through with nothing in it.");
}

export function testMoneySteps(client: PublicClient, me: Address, amount: bigint): Step[] {
  return [
    { label: "Get test dollars", run: async ({ send }) => void (await send({ address: USDC, abi: usdcAbi, functionName: "mint", args: [me, amount] })) },
    {
      label: "Allow them to be made private",
      run: async ({ send }) => {
        const allowed = await client.readContract({ address: USDC, abi: usdcAbi, functionName: "allowance", args: [me, TOKEN] });
        if (allowed < amount) await send({ address: USDC, abi: usdcAbi, functionName: "approve", args: [TOKEN, amount] });
      },
    },
    { label: "Make them private", run: async ({ send }) => void (await send({ address: TOKEN, abi: tokenAbi, functionName: "wrap", args: [me, amount] })) },
  ];
}

type Hidden = { values: Hex[]; proof: Hex };

export function coverSteps(client: PublicClient, me: Address, to: Address, cap: bigint, amount: bigint, gift: boolean, onPlan: (id: bigint) => void): Step[] {
  let hidden: Hidden;
  let receipt: TransactionReceipt;
  return [
    { label: "Encrypt the amounts", run: async ({ encrypt }) => { hidden = await encrypt(PLANS, cap, amount); } },
    allowSteps(client, me, PLANS),
    {
      label: "Create the plan and fill the pot",
      run: async ({ send }) => {
        receipt = await send({ ...plans, functionName: "createAndFund", args: [to, hidden.values[0], hidden.values[1], hidden.proof] });
        const [created] = parseEventLogs({ abi: coverPlansAbi, logs: receipt.logs, eventName: "PlanCreated" });
        if (!created) throw new Plain("The plan was created, but this page couldn't find its number. It will be on your home screen.");
        onPlan(created.args.planId);
      },
    },
    { label: "Check that the money arrived", run: ({ read }) => confirmMoved(receipt, me, read) },
    ...(gift ? [{ label: "Send them a little test BNB for fees", run: async ({ give }: Tools) => void (await give(to, GAS_GIFT)) }] : []),
  ];
}

export function fundSteps(client: PublicClient, me: Address, id: bigint, amount: bigint): Step[] {
  let hidden: Hidden;
  let receipt: TransactionReceipt;
  return [
    { label: "Encrypt the amount", run: async ({ encrypt }) => { hidden = await encrypt(PLANS, amount); } },
    allowSteps(client, me, PLANS),
    { label: "Add it to the pot", run: async ({ send }) => { receipt = await send({ ...plans, functionName: "fund", args: [id, hidden.values[0], hidden.proof] }); } },
    { label: "Check that the money arrived", run: ({ read }) => confirmMoved(receipt, me, read) },
  ];
}

const hiddenCall = (label: string, functionName: "setNextCap" | "setFloor" | "accept", id: bigint, amount: bigint): Step[] => {
  let hidden: Hidden;
  return [
    { label: "Encrypt the amount", run: async ({ encrypt }) => { hidden = await encrypt(PLANS, amount); } },
    { label, run: async ({ send }) => void (await send({ ...plans, functionName, args: [id, hidden.values[0], hidden.proof] })) },
  ];
};

export const checkStep = (id: bigint, label = "Run a check"): Step => ({
  label,
  run: async ({ send }) => void (await send({ ...plans, functionName: "check", args: [id] })),
});
export const acceptSteps = (id: bigint, floor: bigint) => [...hiddenCall("Accept the plan", "accept", id, floor), checkStep(id, "Run your first check")];
export const floorSteps = (id: bigint, floor: bigint) => hiddenCall("Save your new floor", "setFloor", id, floor);
export const capSteps = (id: bigint, cap: bigint) => hiddenCall("Save the new limit", "setNextCap", id, cap);
export const closeStep = (id: bigint): Step => ({
  label: "Close the plan",
  run: async ({ send }) => void (await send({ ...plans, functionName: "close", args: [id] })),
});

export function paySteps(client: PublicClient, id: bigint, to: Address, amount: bigint): Step[] {
  let hidden: Hidden;
  let receipt: TransactionReceipt;
  return [
    { label: "Encrypt the amount", run: async ({ encrypt }) => { hidden = await encrypt(PLANS, amount); } },
    { label: "Send the payment", run: async ({ send }) => { receipt = await send({ ...plans, functionName: "pay", args: [id, to, hidden.values[0], hidden.proof] }); } },
    {
      label: "Check that it went through",
      run: async ({ read }) => {
        // Compare the balance on either side of the payment. The deployed contract does not let the sender read the
        // amount in its `Paid` event.
        const pocketAt = async (blockNumber: bigint) => {
          const [, pocket] = await client.readContract({ ...plans, functionName: "handles", args: [id], blockNumber });
          return read(PLANS, pocket);
        };
        if ((await pocketAt(receipt.blockNumber)) >= (await pocketAt(receipt.blockNumber - 1n)))
          throw new Plain("No money moved. You had less than that amount, so nothing was sent.");
      },
    },
  ];
}
