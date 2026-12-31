"use client";

import { coverPlansAbi } from "@covertide/shared";
import { useDecryptValues, useGrantPermit, useHasPermit } from "@zama-fhe/react-sdk";
import { useEffect, useMemo, useState } from "react";
import type { Address, Hex } from "viem";
import { isAddressEqual } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { PLANS, READABLE, TOKEN } from "./chain";
import { tokenAbi } from "./token-abi";

const plans = { address: PLANS, abi: coverPlansAbi } as const;
export const STATUS = ["None", "Invited", "Active", "Closed", "Cancelled"] as const;
export type Status = (typeof STATUS)[number];
const EMPTY = /^0x0*$/;
const LIST = 50; // the newest plans to show. Anyone can invite anyone, so a list can hold strangers.

export type Plan = {
  id: bigint;
  sponsor: Address;
  recipient: Address;
  status: Status;
  nextCheck: number;
  periodEnd: number;
  statementEnd: number;
};

type Info = readonly [Address, Address, number, bigint, bigint, bigint];
const toPlan = (id: bigint, [sponsor, recipient, status, nextCheck, periodEnd, statementEnd]: Info): Plan => ({
  id,
  sponsor,
  recipient,
  status: STATUS[status] ?? "None",
  nextCheck: Number(nextCheck),
  periodEnd: Number(periodEnd),
  statementEnd: Number(statementEnd),
});

export function useSettings() {
  const { data } = useReadContracts({
    allowFailure: false,
    contracts: [{ ...plans, functionName: "checkInterval" }, { ...plans, functionName: "period" }],
    query: { staleTime: Infinity },
  });
  return data && { interval: Number(data[0]), period: Number(data[1]) };
}

export function useMyPlans(me: Address) {
  const list = useReadContract({ ...plans, functionName: "plansOf", args: [me], query: { refetchInterval: 15_000 } });
  const ids = useMemo(() => {
    const [sponsored = [], received = []] = list.data ?? [];
    return [...sponsored.slice(-LIST).reverse(), ...received.slice(-LIST).reverse()];
  }, [list.data]);
  const infos = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...plans, functionName: "planInfo" as const, args: [id] as const })),
    query: { enabled: ids.length > 0, refetchInterval: 15_000 },
  });
  const all = infos.data?.map((info, i) => toPlan(ids[i]!, info as Info)) ?? [];
  return {
    loading: list.isPending || (ids.length > 0 && infos.isPending),
    failed: list.isError || infos.isError,
    retry: () => void Promise.all([list.refetch(), infos.refetch()]),
    covering: all.filter((p) => isAddressEqual(p.sponsor, me)),
    covered: all.filter((p) => isAddressEqual(p.recipient, me)),
  };
}

export function usePlan(id: bigint) {
  const query = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...plans, functionName: "planInfo", args: [id] },
      { ...plans, functionName: "handles", args: [id] },
    ],
    query: { refetchInterval: 10_000 },
  });
  const [info, handles] = query.data ?? [];
  return {
    ...query,
    plan: info && toPlan(id, info as Info),
    hidden: handles && { pocket: handles[1], floor: handles[2], cap: handles[3], nextCap: handles[4], statement: handles[6] },
  };
}

/** Private amounts. Nothing is decrypted, and the wallet is not asked, until `reveal` is called from a click. */
export function useReveal(values: { handle?: Hex; contract: Address }[]) {
  const permit = useHasPermit({ contractAddresses: READABLE });
  const grant = useGrantPermit();
  const inputs = values
    .filter((v) => v.handle && !EMPTY.test(v.handle))
    .map((v) => ({ encryptedValue: v.handle!, contractAddress: v.contract }));
  const query = useDecryptValues(inputs, { enabled: !!permit.data && inputs.length > 0 });

  // A value can take a few seconds to become readable after its transaction, so a failed read is tried again.
  const { isError, refetch } = query;
  useEffect(() => {
    if (!isError) return;
    const timer = setTimeout(() => void refetch(), 5000);
    return () => clearTimeout(timer);
  }, [isError, refetch, query.errorUpdatedAt]);

  const amount = (handle?: Hex) => {
    const value = handle && query.data?.[handle];
    return typeof value === "bigint" ? value : undefined;
  };
  return {
    open: !!permit.data,
    checking: permit.isPending,
    asking: grant.isPending,
    error: grant.error,
    reading: !!permit.data && inputs.length > 0 && !query.data,
    slow: isError,
    reveal: () => grant.mutate(READABLE),
    amount,
  };
}

export function useBalance(me: Address) {
  const handle = useReadContract({ address: TOKEN, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [me], query: { refetchInterval: 15_000 } });
  const secret = useReveal([{ handle: handle.data, contract: TOKEN }]);
  const none = !!handle.data && EMPTY.test(handle.data);
  return { ...secret, none, balance: none ? 0n : secret.amount(handle.data), refetch: handle.refetch };
}

export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 5000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
