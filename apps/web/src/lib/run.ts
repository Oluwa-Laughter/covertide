"use client";

import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { Address, Hex, SimulateContractParameters, TransactionReceipt } from "viem";
import { useConnection, usePublicClient, useWalletClient } from "wagmi";
import { chain, READABLE } from "./chain";
import { explain, isRejection, Plain } from "./errors";

export type Phase = "waiting" | "encrypting" | "retrying" | "wallet" | "mining" | "reading" | "done" | "failed";
export type StepView = { label: string; phase: Phase; hash?: Hex };

export type Tools = {
  me: Address;
  /** Encrypts amounts under one proof, for one contract. */
  encrypt: (contract: Address, ...amounts: bigint[]) => Promise<{ values: Hex[]; proof: Hex }>;
  /** Sends one contract call and waits until it is mined. Use once per step. */
  send: (call: Call) => Promise<TransactionReceipt>;
  /** Sends test BNB and waits until it is mined. */
  give: (to: Address, value: bigint) => Promise<TransactionReceipt>;
  /** Decrypts one amount the connected wallet is allowed to read. */
  read: (contract: Address, handle: Hex) => Promise<bigint>;
  /** Reads a value the contract made public, with the proof the contract needs to accept it. */
  ask: (handle: Hex) => Promise<{ value: bigint | boolean; proof: Hex }>;
};
type Call = Pick<SimulateContractParameters, "address" | "abi" | "functionName" | "args" | "value">;
export type Step = { label: string; run: (tools: Tools) => Promise<void> };

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Runs steps in order and shows what is really happening. After a failure, `retry` continues from the step that failed.
 * A transaction that was already sent is waited for, never sent twice.
 */
export function useRun() {
  const sdk = useZamaSDK();
  const client = usePublicClient({ chainId: chain.id });
  const { data: wallet } = useWalletClient({ chainId: chain.id });
  const { address } = useConnection();
  const queries = useQueryClient();
  const [views, setViews] = useState<StepView[]>([]);
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const job = useRef<{ steps: Step[]; at: number; sent: Map<number, Hex> }>(undefined);

  const work = useCallback(async () => {
    const current = job.current;
    if (!current || !client || !wallet || !address) return;
    const show = (patch: Partial<StepView>) => {
      const at = current.at; // read now: React may run the update after the next step has begun
      setViews((list) => list.map((view, i) => (i === at ? { ...view, ...patch } : view)));
    };

    const settle = async (send: () => Promise<Hex>) => {
      let hash = current.sent.get(current.at);
      if (!hash) {
        show({ phase: "wallet" });
        hash = await send();
        current.sent.set(current.at, hash);
      }
      show({ phase: "mining", hash });
      let cancelled = false;
      const receipt = await client.waitForTransactionReceipt({
        hash,
        timeout: 120_000,
        onReplaced: ({ reason, transaction }) => {
          cancelled = reason !== "repriced";
          show({ hash: transaction.hash });
        },
      });
      if (cancelled || receipt.status !== "success") {
        current.sent.delete(current.at);
        throw new Plain(cancelled ? "The transaction was cancelled in your wallet." : "The network refused this transaction. Nothing changed except the fee.");
      }
      return receipt;
    };

    // A new value takes a few seconds to become readable after its transaction.
    const patiently = async <T,>(get: () => Promise<T>) => {
      show({ phase: "reading" });
      for (let attempt = 1; ; attempt++) {
        try {
          return await get();
        } catch (failure) {
          if (attempt === 8 || isRejection(failure)) throw failure;
          await pause(4000);
        }
      }
    };

    const tools: Tools = {
      me: address,
      encrypt: async (contract, ...amounts) => {
        for (let attempt = 1; ; attempt++) {
          show({ phase: attempt === 1 ? "encrypting" : "retrying" });
          try {
            const { encryptedValues, inputProof } = await sdk.encrypt({
              values: amounts.map((value) => ({ value, type: "euint64" as const })),
              contractAddress: contract,
              userAddress: address,
            });
            return { values: encryptedValues as Hex[], proof: inputProof };
          } catch (failure) {
            if (attempt === 3) throw failure;
            await pause(2000 * attempt);
          }
        }
      },
      send: (call) =>
        settle(async () => {
          // Running it first turns a revert into a clear message before the wallet opens.
          const { request } = await client.simulateContract({ ...call, account: address, chain } as unknown as SimulateContractParameters);
          return wallet.writeContract(request as Parameters<typeof wallet.writeContract>[0]);
        }),
      give: (to, value) => settle(() => wallet.sendTransaction({ to, value, chain, account: wallet.account })),
      read: async (contract, handle) => {
        // Ask once for everything the app reads, so no later screen needs another signature.
        if (!(await sdk.permits.hasPermit(READABLE))) {
          show({ phase: "wallet" });
          await sdk.permits.grantPermit(READABLE);
        }
        return patiently(async () => {
          const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: contract }]);
          return values[handle] as bigint;
        });
      },
      ask: (handle) =>
        patiently(async () => {
          const { clearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([handle]);
          return { value: Object.values(clearValues)[0] as bigint | boolean, proof: decryptionProof };
        }),
    };

    setRunning(true);
    setError(undefined);
    try {
      while (current.at < current.steps.length) {
        await current.steps[current.at]!.run(tools);
        show({ phase: "done" });
        current.at++;
      }
      setFinished(true);
    } catch (failure) {
      show({ phase: "failed" });
      setError(explain(failure));
    } finally {
      setRunning(false);
      void queries.invalidateQueries();
    }
  }, [address, client, queries, sdk, wallet]);

  const start = (steps: Step[]) => {
    job.current = { steps, at: 0, sent: new Map() };
    setFinished(false);
    setViews(steps.map(({ label }) => ({ label, phase: "waiting" })));
    void work();
  };
  const reset = () => {
    job.current = undefined;
    setViews([]);
    setError(undefined);
    setFinished(false);
  };
  return { ready: !!wallet, views, error, running, finished, start, retry: () => void work(), reset };
}
