"use client";

import { coverLoansAbi, coverPlansAbi } from "@covertide/shared";
import { useMemo } from "react";
import { parseEventLogs, type Address, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { LOANS, PLANS } from "./chain";
import { Plain } from "./errors";
import type { Step, Tools } from "./run";
import { allowSteps, GAS_GIFT } from "./steps";

const loans = { address: LOANS, abi: coverLoansAbi } as const;
const LOAN_STATUS = ["None", "Open", "Overdue", "Settled"] as const;
const EMPTY = /^0x0*$/;
const LIST = 50;

export type Loan = {
  id: bigint;
  borrower: Address;
  dueAt: number;
  status: (typeof LOAN_STATUS)[number];
  collateral: bigint;
  debt: Hex;
  asked: boolean;
};
type Info = readonly [Address, bigint, number, bigint, Hex, Hex];
const toLoan = (id: bigint, [borrower, dueAt, status, collateral, debt, cleared]: Info): Loan => ({
  id,
  borrower,
  dueAt: Number(dueAt),
  status: LOAN_STATUS[status] ?? "None",
  collateral,
  debt,
  asked: !EMPTY.test(cleared),
});

export function useLoanTerm() {
  const { data } = useReadContract({ ...loans, functionName: "term", query: { staleTime: Infinity } });
  return data === undefined ? undefined : Number(data);
}

/** The most this BNB can borrow, a little under the contract's limit so a small price move cannot turn a loan into zero. */
export function useLimit(collateral?: bigint) {
  const query = useReadContract({ ...loans, functionName: "limitFor", args: [collateral ?? 0n], query: { enabled: !!collateral, refetchInterval: 20_000 } });
  const pool = useReadContract({ ...loans, functionName: "available", query: { refetchInterval: 20_000 } });
  return {
    limit: query.data === undefined ? undefined : (query.data * 98n) / 100n,
    // The pool sets aside the whole public limit, not what is really borrowed, so nobody can probe it for loan sizes.
    room: pool.data,
    tooBig: query.data !== undefined && pool.data !== undefined && query.data > pool.data,
    error: query.error ?? pool.error,
  };
}

export function useLoan(id: bigint) {
  const query = useReadContract({ ...loans, functionName: "loanInfo", args: [id], query: { refetchInterval: 10_000 } });
  return { ...query, loan: query.data && toLoan(id, query.data as Info) };
}

export function useMyLoans(me: Address) {
  const list = useReadContract({ ...loans, functionName: "loansOf", args: [me], query: { refetchInterval: 15_000 } });
  const ids = useMemo(() => (list.data ?? []).slice(-LIST).reverse(), [list.data]);
  const infos = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...loans, functionName: "loanInfo" as const, args: [id] as const })),
    query: { enabled: ids.length > 0, refetchInterval: 15_000 },
  });
  return {
    failed: list.isError || infos.isError,
    retry: () => void Promise.all([list.refetch(), infos.refetch()]),
    loans: (infos.data ?? []).map((info, i) => toLoan(ids[i]!, info as Info)),
  };
}

export function useClaimable(me: Address) {
  return useReadContract({ ...loans, functionName: "claimable", args: [me], query: { refetchInterval: 15_000 } });
}

// ------------------------------------------------------------------ steps

type Hidden = { values: Hex[]; proof: Hex };
const debtAt = async (client: PublicClient, id: bigint, blockNumber: bigint) => (await client.readContract({ ...loans, functionName: "loanInfo", args: [id], blockNumber }))[4];

/** `plan` is read when the step runs, because a plan made earlier in the same job has no number yet. */
export function borrowSteps(client: PublicClient, plan: () => bigint, collateral: bigint, amount: bigint, onLoan: (id: bigint) => void): Step[] {
  let hidden: Hidden;
  let receipt: TransactionReceipt;
  let loan: bigint;
  return [
    { label: "Encrypt the loan", run: async ({ encrypt }) => { hidden = await encrypt(LOANS, amount); } },
    {
      label: "Lock your BNB and borrow",
      run: async ({ send }) => {
        receipt = await send({ ...loans, functionName: "borrow", args: [plan(), hidden.values[0], hidden.proof], value: collateral });
        const [borrowed] = parseEventLogs({ abi: coverLoansAbi, logs: receipt.logs, eventName: "Borrowed" });
        if (!borrowed) throw new Plain("The loan was made, but this page couldn't find its number. It will be on your home screen.");
        loan = borrowed.args.loanId;
        onLoan(loan);
      },
    },
    {
      // The debt is built from what the pool really sent, so a debt of zero means nothing was lent.
      label: "Check that the money arrived",
      run: async ({ read }) => {
        if ((await read(LOANS, await debtAt(client, loan, receipt.blockNumber))) === 0n)
          throw new Plain("Nothing was lent, because the BNB price dropped and that amount went over your limit. You owe nothing. Open the loan to take your BNB back.");
      },
    },
  ];
}

/** For someone who has BNB and no dollars: makes the plan, then borrows straight into its pot. */
export function coverByBorrowingSteps(client: PublicClient, to: Address, cap: bigint, collateral: bigint, amount: bigint, gift: boolean, onPlan: (id: bigint) => void, onLoan: (id: bigint) => void): Step[] {
  let hidden: Hidden;
  let plan = 0n;
  return [
    { label: "Encrypt their limit", run: async ({ encrypt }) => { hidden = await encrypt(PLANS, cap); } },
    {
      label: "Create the plan",
      run: async ({ send }) => {
        const receipt = await send({ address: PLANS, abi: coverPlansAbi, functionName: "createPlan", args: [to, hidden.values[0], hidden.proof] });
        const [created] = parseEventLogs({ abi: coverPlansAbi, logs: receipt.logs, eventName: "PlanCreated" });
        if (!created) throw new Plain("The plan was created, but this page couldn't find its number. Open it from your home screen, then borrow into it.");
        plan = created.args.planId;
        onPlan(plan);
      },
    },
    ...borrowSteps(client, () => plan, collateral, amount, onLoan),
    ...(gift ? [{ label: "Send them a little test BNB for fees", run: async ({ give }: Tools) => void (await give(to, GAS_GIFT)) }] : []),
  ];
}

/** Proves the debt is zero, then returns the BNB. */
export function releaseSteps(client: PublicClient, id: bigint, asked: boolean): Step[] {
  let proof: Hex;
  return [
    ...(asked ? [] : [{ label: "Ask whether anything is still owed", run: async ({ send }: Tools) => void (await send({ ...loans, functionName: "askRelease", args: [id] })) }]),
    {
      label: "Get proof that it is paid",
      run: async ({ ask }) => {
        const [, , , , , cleared] = await client.readContract({ ...loans, functionName: "loanInfo", args: [id] });
        const answer = await ask(cleared);
        if (!answer.value) throw new Plain("This loan isn't fully repaid yet. Pay the rest, then your BNB comes back.");
        proof = answer.proof;
      },
    },
    { label: "Get your BNB back", run: async ({ send }) => void (await send({ ...loans, functionName: "release", args: [id, proof] })) },
  ];
}

export function repaySteps(client: PublicClient, me: Address, id: bigint, amount: bigint, all: boolean): Step[] {
  let hidden: Hidden;
  let receipt: TransactionReceipt;
  return [
    { label: "Encrypt the amount", run: async ({ encrypt }) => { hidden = await encrypt(LOANS, amount); } },
    allowSteps(client, me, LOANS),
    { label: "Repay", run: async ({ send }) => { receipt = await send({ ...loans, functionName: "repay", args: [id, hidden.values[0], hidden.proof] }); } },
    {
      label: "Check that it went through",
      run: async ({ read }) => {
        const [before, after] = [await debtAt(client, id, receipt.blockNumber - 1n), await debtAt(client, id, receipt.blockNumber)];
        if ((await read(LOANS, after)) >= (await read(LOANS, before)))
          throw new Plain("No money moved, because your wallet didn't have enough private dollars. Your loan hasn't changed.");
      },
    },
    ...(all ? releaseSteps(client, id, true) : []),
  ];
}

/** For a late loan. Anyone may do this. It makes the unpaid amount public. */
export function settleSteps(client: PublicClient, loan: Loan): Step[] {
  let debt: bigint;
  let proof: Hex;
  return [
    ...(loan.status === "Open" ? [{ label: "Stop repayments and reveal what is owed", run: async ({ send }: Tools) => void (await send({ ...loans, functionName: "askOverdue", args: [loan.id] })) }] : []),
    {
      label: "Read the unpaid amount",
      run: async ({ ask }) => {
        const [, , , , handle] = await client.readContract({ ...loans, functionName: "loanInfo", args: [loan.id] });
        const answer = await ask(handle);
        debt = BigInt(answer.value);
        proof = answer.proof;
      },
    },
    { label: "Settle, and return the BNB that is left", run: async ({ send }) => void (await send({ ...loans, functionName: "settleOverdue", args: [loan.id, debt, proof] })) },
  ];
}

export const claimStep = (me: Address): Step => ({
  label: "Collect your BNB",
  run: async ({ send }) => void (await send({ ...loans, functionName: "claim", args: [me] })),
});
