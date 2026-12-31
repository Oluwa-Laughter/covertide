"use client";

import { useEffect, useState } from "react";
import { isAddressEqual } from "viem";
import { useConnection, usePublicClient } from "wagmi";
import { LOANS } from "@/lib/chain";
import { explain } from "@/lib/errors";
import { bnb, centsUp, day, dollars, owed, parseDollars, short } from "@/lib/format";
import { claimStep, releaseSteps, repaySteps, settleSteps, useClaimable, type Loan as LoanData } from "@/lib/loans";
import { useBalance, useNow, useReveal } from "@/lib/plans";
import { useRun, type Step } from "@/lib/run";
import { Steps } from "./Steps";
import { TestMoney } from "./TestMoney";
import { Amount, Button, Note, Sheet } from "./ui";

function Repay({ loan, debt, open, onClose }: { loan: LoanData; debt: bigint; open: boolean; onClose: () => void }) {
  const client = usePublicClient()!;
  const mine = useBalance(loan.borrower);
  const job = useRun();
  const [text, setText] = useState("");
  const amount = parseDollars(text);
  const most = centsUp(debt); // the contract never takes more than the debt, so rounding up to a cent is safe
  const needed = amount !== undefined && amount > debt ? debt : amount;
  const lacking = needed !== undefined && mine.balance !== undefined && needed > mine.balance;
  const close = () => { onClose(); job.reset(); setText(""); };
  return (
    <Sheet title="Repay" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <>
          <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (amount) job.start(repaySteps(client, loan.borrower, loan.id, amount, amount >= debt)); }}>
            <Amount label="Amount" hint={`You owe ${owed(debt)}.${mine.balance === undefined ? "" : ` You have ${dollars(mine.balance)}.`}`} value={text} onText={setText} max={most} problem="That is more than you owe." />
            <button type="button" onClick={() => setText(dollars(most).slice(1))} className="-mt-4 min-h-11 justify-self-start font-semibold text-tide underline underline-offset-4">Repay everything</button>
            {lacking && <Note tone="bad">You don&rsquo;t have that many private dollars.</Note>}
            {amount !== undefined && amount >= debt && !lacking && <Note>This pays off the loan and returns your {bnb(loan.collateral)} in the same go.</Note>}
            <Button type="submit" disabled={!amount || amount > most || mine.balance === undefined || lacking || !job.ready}>Repay</Button>
          </form>
          <div className="mt-3"><TestMoney /></div>
        </>
      )}
    </Sheet>
  );
}

function Do({ title, text, action, steps, open, onClose, danger }: { title: string; text: string; action: string; steps: () => Step[]; open: boolean; onClose: () => void; danger?: boolean }) {
  const job = useRun();
  const close = () => { onClose(); job.reset(); };
  return (
    <Sheet title={title} open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <>
          <p className="text-slate">{text}</p>
          <Button look={danger ? "danger" : "main"} className="mt-6" disabled={!job.ready} onClick={() => job.start(steps())}>{action}</Button>
        </>
      )}
    </Sheet>
  );
}

export function Loan({ loan }: { loan: LoanData }) {
  const me = useConnection().address!;
  const client = usePublicClient()!;
  const now = useNow();
  const mine = isAddressEqual(me, loan.borrower);
  const secret = useReveal(mine ? [{ handle: loan.debt, contract: LOANS }] : []);
  const claimable = useClaimable(me);
  const [sheet, setSheet] = useState<"repay" | "release" | "settle" | "claim">();
  const debt = secret.amount(loan.debt);
  const [known, setKnown] = useState<bigint>(); // the last debt read, so the repay window survives a refresh
  useEffect(() => { if (debt !== undefined) setKnown(debt); }, [debt]);
  const open = loan.status === "Open";
  const late = open && now >= loan.dueAt;
  const paid = debt === 0n;
  const shut = () => setSheet(undefined);

  const headline = loan.status === "Settled" ? "Settled" : debt === undefined ? (secret.open && mine ? "Reading" : "Hidden") : owed(debt);

  return (
    <div className="mx-auto max-w-2xl">
      <section className="rounded-[2rem] bg-deep p-7 text-foam sm:p-9">
        <h1 className="font-sans text-lg font-semibold tracking-normal text-mist">{loan.status === "Settled" ? "This loan is" : mine ? "You owe" : `${short(loan.borrower)} owes`}</h1>
        <p className="mt-1 font-display text-[clamp(3.2rem,14vw,5.5rem)] leading-none font-bold tracking-tight" aria-live="polite">{headline}</p>
        <p className="mt-4 text-mist">
          {loan.status === "Settled" ? "Nothing more to do." : loan.status === "Overdue" ? "Repayments have stopped. The unpaid amount is now public." : paid ? "All paid. Your BNB is ready to come back." : late ? "This loan is late." : `Due ${day(loan.dueAt)}.`}
        </p>
        {mine && open && !secret.open && (
          <button type="button" onClick={secret.reveal} disabled={secret.asking || secret.checking} className="mt-6 min-h-12 rounded-full bg-foam px-6 font-semibold text-deep transition-colors duration-200 hover:bg-white disabled:opacity-50">
            {secret.asking ? "Confirm in your wallet" : "Show what I owe"}
          </button>
        )}
      </section>
      {secret.error && <div className="mt-4"><Note tone="bad">{explain(secret.error)}</Note></div>}
      {mine && late && !paid && <div className="mt-5"><Note tone="bad">Repay now if you can. Anyone can settle a late loan, which makes the unpaid amount public and takes it from your BNB with 5% on top.</Note></div>}
      {!!claimable.data && <div className="mt-5"><Note>{bnb(claimable.data)} is waiting for you, because your wallet couldn&rsquo;t receive it earlier.</Note></div>}
      <div className="mt-5 flex flex-wrap gap-3">
        {mine && open && !paid && <Button onClick={() => setSheet("repay")} disabled={debt === undefined}>Repay</Button>}
        {mine && open && paid && <Button onClick={() => setSheet("release")}>Get my BNB back</Button>}
        {(loan.status === "Overdue" || (late && !paid)) && <Button look="quiet" onClick={() => setSheet("settle")}>Settle this loan</Button>}
        {!!claimable.data && <Button onClick={() => setSheet("claim")}>Collect BNB</Button>}
      </div>
      <dl className="mt-10 grid border-t-2 border-deep text-base sm:grid-cols-2 sm:gap-x-8">
        {([
          [loan.status === "Settled" ? "BNB that was locked" : "BNB locked", bnb(loan.collateral)],
          ["Due", day(loan.dueAt)],
          ["Who can see the debt", loan.status === "Overdue" ? "Everyone" : loan.status === "Settled" ? "See the settlement" : mine ? "You, and the lender can work it out" : "Them, and the lender can work it out"],
        ] as [string, string][]).filter(([, value]) => value !== "See the settlement").map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-b border-deep/15 py-4"><dt className="text-slate">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>
        ))}
      </dl>
      {/* Stays open through the refresh that follows a full repayment. */}
      {mine && known !== undefined && <Repay loan={loan} debt={known} open={sheet === "repay"} onClose={shut} />}
      <Do title="Get your BNB back" open={sheet === "release"} onClose={shut} action="Get my BNB back" steps={() => releaseSteps(client, loan.id, loan.asked)} text={`This proves nothing is owed, without showing any amount, and returns ${bnb(loan.collateral)} to ${mine ? "your wallet" : "the borrower"}.`} />
      <Do danger title="Settle this loan?" open={sheet === "settle"} onClose={shut} action="Settle it" steps={() => settleSteps(client, loan)} text="This makes the unpaid amount public for good. The lender gets that amount plus 5% in BNB, and the borrower gets the rest back. It can't be undone." />
      <Do title="Collect your BNB" open={sheet === "claim"} onClose={shut} action="Collect it" steps={() => [claimStep(me)]} text="This sends the waiting BNB to your connected wallet." />
    </div>
  );
}
