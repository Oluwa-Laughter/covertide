"use client";

import { useId } from "react";
import type { Address } from "viem";
import { parseEther } from "viem";
import { useBalance as useGas } from "wagmi";
import { explain } from "@/lib/errors";
import { bnb, dollars, every, owed, parseBnb, parseDollars } from "@/lib/format";
import { useLimit, useLoanTerm } from "@/lib/loans";
import { Amount, Note } from "./ui";

const FEES = parseEther("0.002"); // left in the wallet for network fees

export type BorrowText = { lock: string; borrow: string };

export function useBorrow(me: Address, text: BorrowText) {
  const gas = useGas({ address: me });
  const lock = parseBnb(text.lock);
  const amount = parseDollars(text.borrow);
  const { limit, room, tooBig, error } = useLimit(lock);
  const spare = gas.data && (gas.data.value > FEES ? gas.data.value - FEES : 0n);
  const short = lock !== undefined && spare !== undefined && lock > spare;
  const ok = !!lock && !!amount && limit !== undefined && amount <= limit && spare !== undefined && !short && !tooBig;
  return { lock, amount, limit, room, tooBig, error, spare, short, ok, debt: amount && amount + (amount * 200n) / 10_000n };
}

export function BorrowFields({ text, onText, state }: { text: BorrowText; onText: (text: BorrowText) => void; state: ReturnType<typeof useBorrow> }) {
  const id = useId();
  const term = useLoanTerm();
  const { lock, limit, room, tooBig, spare, short, error, debt, ok } = state;
  const bad = text.lock && lock === undefined ? "Enter an amount of BNB, like 0.05." : short ? "You don't have that much BNB to spare." : tooBig ? `The pool can only back ${dollars(room!)} of new loans right now. Lock less BNB.` : undefined;
  return (
    <>
      <div>
        <label htmlFor={id} className="font-semibold">BNB to lock</label>
        <p id={`${id}-hint`} className="mt-1 text-base text-slate">
          Everyone can see this. You get it back when you repay.{spare !== undefined && ` You can lock up to ${bnb(spare)}.`}
        </p>
        <div className="mt-2 flex items-center rounded-2xl border-2 border-deep/20 bg-white px-4 transition-colors duration-200 focus-within:border-tide">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.05"
            value={text.lock}
            onChange={(e) => onText({ ...text, lock: e.target.value })}
            aria-invalid={!!bad}
            aria-describedby={`${id}-hint${bad ? ` ${id}-error` : ""}`}
            className="w-full min-w-0 bg-transparent py-3 font-display text-3xl font-bold outline-none placeholder:text-deep/25"
          />
          <span aria-hidden className="font-display text-xl font-bold text-slate">BNB</span>
        </div>
        {bad && <p id={`${id}-error`} className="mt-2 text-base font-medium text-ember">{bad}</p>}
        {error && <div className="mt-3"><Note tone="bad">{explain(error)}</Note></div>}
      </div>
      <Amount
        label="Borrow"
        hint={limit !== undefined && lock ? `Up to ${dollars(limit)} with this much BNB. The amount is hidden from the public.` : "This amount is hidden from the public."}
        value={text.borrow}
        onText={(borrow) => onText({ ...text, borrow })}
        max={limit}
        problem="That is more than this BNB can borrow. Lock more, or borrow less."
      />
      {ok && term !== undefined && (
        <div className="rounded-[1.5rem] bg-lamp/35 px-5 py-4">
          <p className="font-display text-xl font-bold">You will owe {owed(debt!)} within {term === 86_400 ? "one day" : every(term)}.</p>
          <p className="mt-2 text-base">
            That is the loan plus a 2% fee. If you are late, what you still owe becomes public, which also hints at how much you borrowed. It is taken from your BNB with 5% on top, and the rest comes back to you.
          </p>
        </div>
      )}
    </>
  );
}
