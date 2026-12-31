"use client";

import Link from "next/link";
import { useState } from "react";
import type { Hex } from "viem";
import { usePublicClient } from "wagmi";
import { PLANS } from "@/lib/chain";
import { explain } from "@/lib/errors";
import { day, dollars, every, parseDollars, short, until } from "@/lib/format";
import { useBalance, useNow, useReveal, useSettings, type Plan } from "@/lib/plans";
import { useRun } from "@/lib/run";
import { capSteps, fundSteps } from "@/lib/steps";
import { CheckSheet, CloseSheet } from "./Recipient";
import { Steps } from "./Steps";
import { TestMoney } from "./TestMoney";
import { Amount, Button, Note, Share, Sheet } from "./ui";

type Hidden = { cap: Hex; nextCap: Hex; statement: Hex };

function AddMoney({ plan, open, onClose }: { plan: Plan; open: boolean; onClose: () => void }) {
  const client = usePublicClient()!;
  const mine = useBalance(plan.sponsor);
  const job = useRun();
  const [text, setText] = useState("");
  const amount = parseDollars(text);
  const close = () => { onClose(); job.reset(); setText(""); };
  return (
    <Sheet title="Add to the pot" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (amount) job.start(fundSteps(client, plan.sponsor, plan.id, amount)); }}>
          <Amount label="Amount" hint={mine.balance === undefined ? "Show your balance first, so we can check you have enough." : `You have ${dollars(mine.balance)}.`} value={text} onText={setText} max={mine.balance} problem="That is more than you have." />
          {mine.balance === undefined && !mine.open && <Button look="quiet" onClick={mine.reveal} disabled={mine.asking}>{mine.asking ? "Confirm in your wallet" : "Show my balance"}</Button>}
          <Button type="submit" disabled={!amount || mine.balance === undefined || amount > mine.balance || !job.ready}>Add money</Button>
        </form>
      )}
      {job.views.length === 0 && <div className="mt-3"><TestMoney /></div>}
    </Sheet>
  );
}

function Limit({ plan, time, open, onClose }: { plan: Plan; time: string; open: boolean; onClose: () => void }) {
  const job = useRun();
  const [text, setText] = useState("");
  const cap = parseDollars(text);
  const close = () => { onClose(); job.reset(); setText(""); };
  return (
    <Sheet title="Change the limit" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (cap !== undefined) job.start(capSteps(plan.id, cap)); }}>
          <Amount label={`The most they can get each ${time}`} hint={`It starts after the current ${time} ends.`} value={text} onText={setText} />
          <Button type="submit" disabled={cap === undefined || !job.ready}>Save</Button>
        </form>
      )}
    </Sheet>
  );
}

export function Sponsor({ plan, hidden }: { plan: Plan; hidden: Hidden }) {
  const secret = useReveal([hidden.cap, hidden.nextCap, hidden.statement].map((handle) => ({ handle, contract: PLANS })));
  const settings = useSettings();
  const now = useNow();
  const [sheet, setSheet] = useState<"fund" | "cap" | "check" | "close">();
  const time = settings ? every(settings.period) : "period";
  const invited = plan.status === "Invited";
  const active = plan.status === "Active";
  const total = secret.amount(hidden.statement);
  const noTotal = /^0x0*$/.test(hidden.statement);
  const show = (value?: bigint) => (value === undefined ? (secret.open ? "Reading" : "Hidden") : dollars(value));
  const cap = secret.amount(hidden.cap);
  const next = secret.amount(hidden.nextCap);
  const due = active && now >= plan.nextCheck;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-[clamp(2.6rem,8vw,4.4rem)]">Covering {short(plan.recipient)}</h1>
      {invited && (
        <div className="mt-6 rounded-[2rem] bg-shallow/35 p-7">
          <h2 className="text-2xl">They haven&rsquo;t accepted yet</h2>
          <p className="mt-2 mb-5 text-slate">Send them this link so they can choose their floor and start.</p>
          <Share url={location.href} text="I set up a Covertide plan for you." label="Send them the link" />
        </div>
      )}
      {!invited && (
        <section className="mt-6 rounded-[2rem] bg-deep p-7 text-foam sm:p-9">
          <h2 className="font-sans text-lg font-semibold tracking-normal text-mist">Topped up in the last finished {time}</h2>
          <p className="mt-1 font-display text-[clamp(2.8rem,12vw,5rem)] leading-none font-bold" aria-live="polite">{noTotal ? "Not yet" : show(total)}</p>
          <p className="mt-4 text-mist">
            {noTotal
              ? active ? `Your first total comes with the first check after this ${time} ends, ${until(plan.periodEnd, now)}.` : "The plan closed before the first total. What came back to you shows what went out."
              : `This covers the ${time} that ended ${day(plan.statementEnd)}. Their balance and payments stay private, even from you.`}
          </p>
        </section>
      )}
      {!secret.open && (
        <Button className="mt-5" onClick={secret.reveal} disabled={secret.asking || secret.checking}>{secret.asking ? "Confirm in your wallet" : noTotal ? "Show my limit" : "Show my amounts"}</Button>
      )}
      {secret.error && <div className="mt-4"><Note tone="bad">{explain(secret.error)}</Note></div>}
      {(invited || active) && (
        <div className="mt-5 flex flex-wrap gap-3">
          <Button look="quiet" onClick={() => setSheet("fund")}>Add money</Button>
          <Link href={`/app/borrow#plan-${plan.id}`} className="inline-flex min-h-12 items-center rounded-full border-2 border-deep/20 px-6 font-semibold hover:border-deep">Borrow to add</Link>
          <Button look="quiet" onClick={() => setSheet("cap")}>Change limit</Button>
          {due && <Button look="quiet" onClick={() => setSheet("check")}>Check now</Button>}
        </div>
      )}
      <dl className="mt-10 grid border-t-2 border-deep text-base sm:grid-cols-2 sm:gap-x-8">
        {([
          ["Status", { None: "", Invited: "Waiting for them", Active: "Active", Closed: "Closed", Cancelled: "Cancelled" }[plan.status]],
          [`Limit each ${time}`, show(cap)],
          ...(cap !== undefined && next !== undefined && cap !== next ? [[`Limit from next ${time}`, show(next)]] : []),
          ...(active ? [["Next check", due ? "Ready now" : until(plan.nextCheck, now)]] : []),
          ["Money left in the pot", "Nobody can see it"],
        ] as [string, string][]).map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-b border-deep/15 py-4"><dt className="text-slate">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>
        ))}
      </dl>
      {(invited || active) && <button type="button" onClick={() => setSheet("close")} className="mt-8 min-h-11 font-semibold text-ember underline underline-offset-4">{invited ? "Cancel the invitation" : "Close this plan"}</button>}
      <AddMoney plan={plan} open={sheet === "fund"} onClose={() => setSheet(undefined)} />
      <Limit plan={plan} time={time} open={sheet === "cap"} onClose={() => setSheet(undefined)} />
      <CheckSheet plan={plan} open={sheet === "check"} onClose={() => setSheet(undefined)} after="This checks whether they are below their floor and tops them up if so. You won't be told which happened." />
      <CloseSheet plan={plan} open={sheet === "close"} onClose={() => setSheet(undefined)}>
        Top-ups stop and the money left in the pot comes back to your wallet. {invited ? "They won't be able to accept." : "They keep what they already have."}
      </CloseSheet>
    </div>
  );
}
