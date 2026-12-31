"use client";

import { useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { getAddress, isAddress, isAddressEqual, zeroAddress } from "viem";
import { useBalance as useGas, useConnection } from "wagmi";
import { PLANS } from "@/lib/chain";
import { explain } from "@/lib/errors";
import { dollars, every, parseDollars, short, until } from "@/lib/format";
import { useNow, useReveal, useSettings, type Plan } from "@/lib/plans";
import { useRun } from "@/lib/run";
import { acceptSteps, checkStep, closeStep, floorSteps, paySteps } from "@/lib/steps";
import { Steps } from "./Steps";
import { NeedsGas } from "./TestMoney";
import { Tide } from "./Tide";
import { Amount, Button, Note, Sheet } from "./ui";

type Hidden = { pocket: Hex; floor: Hex };

function Accept({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const job = useRun();
  const settings = useSettings();
  const gas = useGas({ address: plan.recipient });
  const [text, setText] = useState("");
  const floor = parseDollars(text);
  // The plan turns active halfway through, so the parent keeps this mounted until the steps are over.
  return (
    <section className="mx-auto max-w-xl py-4">
      <h1 className="text-[clamp(2.6rem,9vw,4.4rem)]">{job.views.length ? "Starting your plan" : "Someone wants to keep you covered."}</h1>
      {job.views.length > 0 ? (
        <div className="mt-8"><Steps job={job} onDone={onDone} doneLabel="See your money" /></div>
      ) : (
        <form className="mt-6 grid gap-8" onSubmit={(e) => { e.preventDefault(); if (floor) job.start(acceptSteps(plan.id, floor)); }}>
          <p className="text-lg text-slate">
            {short(plan.sponsor)} set money aside for you. Pick the amount you never want to drop below. Every {settings ? every(settings.interval) : "so often"}, a check tops you back up to it.
          </p>
          <Amount label="Your floor" hint="Hidden from everyone, including them." value={text} onText={setText} />
          <Note>They will see the total you were topped up, once per {settings ? every(settings.period) : "period"}. They won&rsquo;t see your balance or what you pay. If you haven&rsquo;t spent anything by the first total, it will be the same as your floor, so they could work your floor out.</Note>
          <NeedsGas balance={gas.data?.value} />
          <Button type="submit" disabled={!floor || !job.ready} className="text-lg sm:justify-self-start">Accept and start</Button>
        </form>
      )}
    </section>
  );
}

function Pay({ plan, pocket, open, onClose }: { plan: Plan; pocket?: bigint; open: boolean; onClose: () => void }) {
  const me = useConnection().address!;
  const job = useRun();
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const amount = parseDollars(text);
  const to = isAddress(who.trim()) ? getAddress(who.trim()) : undefined;
  const bad = who && (!to || isAddressEqual(to, zeroAddress) || isAddressEqual(to, PLANS));
  const close = () => { onClose(); job.reset(); setText(""); setWho(""); };
  return (
    <Sheet title="Send money" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (to && amount) job.start(paySteps(plan.id, to, amount)); }}>
          <label className="block font-semibold">To
            <input value={who} onChange={(e) => setWho(e.target.value)} spellCheck={false} autoComplete="off" placeholder="0x" aria-invalid={!!bad} className="mt-2 w-full rounded-2xl border-2 border-deep/20 bg-white px-4 py-4 font-normal outline-none focus:border-tide" />
          </label>
          <button type="button" onClick={() => setWho(me)} className="-mt-4 min-h-11 justify-self-start font-semibold text-tide underline underline-offset-4">Use my own wallet</button>
          {bad && <Note tone="bad">That address can&rsquo;t receive a payment. Check it and try again.</Note>}
          <Amount label="Amount" hint={pocket === undefined ? undefined : `You have ${dollars(pocket)}.`} value={text} onText={setText} max={pocket} problem="That is more than you have." />
          <p className="text-base text-slate">The person you pay can read the amount. Everyone can see that you paid them, but not how much.</p>
          <Button type="submit" disabled={!to || !!bad || !amount || pocket === undefined || amount > pocket || !job.ready}>Send</Button>
        </form>
      )}
    </Sheet>
  );
}

function Floor({ plan, open, onClose }: { plan: Plan; open: boolean; onClose: () => void }) {
  const job = useRun();
  const [text, setText] = useState("");
  const floor = parseDollars(text);
  const close = () => { onClose(); job.reset(); setText(""); };
  return (
    <Sheet title="Change your floor" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (floor !== undefined) job.start(floorSteps(plan.id, floor)); }}>
          <Amount label="New floor" hint="It counts from the next check. Only you can read it." value={text} onText={setText} />
          <Button type="submit" disabled={floor === undefined || !job.ready}>Save</Button>
        </form>
      )}
    </Sheet>
  );
}

export function CloseSheet({ plan, open, onClose, children }: { plan: Plan; open: boolean; onClose: () => void; children: React.ReactNode }) {
  const job = useRun();
  const close = () => { onClose(); job.reset(); };
  return (
    <Sheet title="Close this plan?" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <>
          <p className="text-slate">{children}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button look="danger" disabled={!job.ready} onClick={() => job.start([closeStep(plan.id)])}>Close the plan</Button>
            <Button look="quiet" onClick={close}>Keep it</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

export function CheckSheet({ plan, open, onClose, after }: { plan: Plan; open: boolean; onClose: () => void; after: string }) {
  const job = useRun();
  const close = () => { onClose(); job.reset(); };
  return (
    <Sheet title="Run a check now" open={open} locked={job.running} onClose={close}>
      {job.views.length > 0 ? <Steps job={job} onDone={close} /> : (
        <>
          <p className="text-slate">{after}</p>
          <Button className="mt-6" disabled={!job.ready} onClick={() => job.start([checkStep(plan.id)])}>Run the check</Button>
        </>
      )}
    </Sheet>
  );
}

function Money({ plan, hidden }: { plan: Plan; hidden: Hidden }) {
  const secret = useReveal([{ handle: hidden.pocket, contract: PLANS }, { handle: hidden.floor, contract: PLANS }]);
  const now = useNow();
  const [sheet, setSheet] = useState<"pay" | "floor" | "check" | "close">();
  const active = plan.status === "Active";
  const fresh = secret.amount(hidden.pocket);
  const floor = secret.amount(hidden.floor);

  // While a new balance is being read, keep the last one on screen and say so.
  const [pocket, setPocket] = useState<bigint>();
  const [news, setNews] = useState<string>();
  const before = useRef<bigint>(undefined);
  useEffect(() => {
    if (!secret.open) { before.current = undefined; setPocket(undefined); setNews(undefined); return; }
    if (fresh === undefined) return;
    if (before.current !== undefined && fresh > before.current) setNews(`Topped up by ${dollars(fresh - before.current)}`);
    else if (before.current !== undefined && fresh < before.current) setNews(undefined);
    before.current = fresh;
    setPocket(fresh);
  }, [fresh, secret.open]);

  const updating = secret.open && fresh === undefined;
  const full = floor === undefined || pocket === undefined ? 1 : Math.max(Number(floor) * 1.6, Number(pocket), 1);
  const due = active && now >= plan.nextCheck;

  return (
    <div className="mx-auto max-w-2xl">
      <Tide share={pocket === undefined ? undefined : Number(pocket) / full} floor={floor === undefined || pocket === undefined ? undefined : Number(floor) / full}>
        <h1 className="font-sans text-lg font-semibold tracking-normal">You have</h1>
        <p className="mt-1 font-display text-[clamp(3.4rem,15vw,6rem)] leading-none font-bold tracking-tight">{pocket === undefined ? "Hidden" : dollars(pocket)}</p>
        <div className="mt-3 min-h-14 font-medium" aria-live="polite">
          {!secret.open && <Button className="mt-1" onClick={secret.reveal} disabled={secret.asking || secret.checking}>{secret.asking ? "Confirm in your wallet" : "Show my money"}</Button>}
          {updating && <p>{secret.slow ? "Still reading. The network is slow." : pocket === undefined ? "Reading it for you" : "Reading your new balance"}</p>}
          {!updating && secret.open && news && <p>{news}.{floor !== undefined && pocket !== undefined && pocket < floor && " That was everything available, so you are still below your floor."}</p>}
        </div>
      </Tide>
      {secret.error && <div className="mt-4"><Note tone="bad">{explain(secret.error)}</Note></div>}
      {!active && <div className="mt-5"><Note>This plan is closed, so there won&rsquo;t be any more top-ups. What you have is still yours to spend.</Note></div>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => setSheet("pay")} disabled={!pocket}>Send money</Button>
        {active && <Button look="quiet" onClick={() => setSheet("floor")}>Change floor</Button>}
        {due && <Button look="quiet" onClick={() => setSheet("check")}>Check now</Button>}
      </div>
      <dl className="mt-10 grid border-t-2 border-deep text-base sm:grid-cols-2 sm:gap-x-8">
        {([
          ["Covered by", short(plan.sponsor)],
          ["Your floor", floor === undefined ? "Hidden" : dollars(floor)],
          ...(active ? [["Next check", due ? "Ready now" : until(plan.nextCheck, now)]] : []),
          ["Who can see your balance", "Only you"],
        ] as [string, string][]).map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-b border-deep/15 py-4"><dt className="text-slate">{name}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
      {active && <button type="button" onClick={() => setSheet("close")} className="mt-8 min-h-11 font-semibold text-ember underline underline-offset-4">Close this plan</button>}
      <Pay plan={plan} pocket={pocket} open={sheet === "pay"} onClose={() => setSheet(undefined)} />
      <Floor plan={plan} open={sheet === "floor"} onClose={() => setSheet(undefined)} />
      <CheckSheet plan={plan} open={sheet === "check"} onClose={() => setSheet(undefined)} after="If you are below your floor, this tops you up from the pot. If you aren't, nothing moves. Both look the same on the chain. If nothing has happened on this plan since the last check, people can guess that it did nothing." />
      <CloseSheet plan={plan} open={sheet === "close"} onClose={() => setSheet(undefined)}>
        The money left in the pot goes back to {short(plan.sponsor)}, and top-ups stop. You keep what you already have. The amount returned shows them how much you were topped up since their last total.
      </CloseSheet>
    </div>
  );
}

export function Recipient({ plan, hidden }: { plan: Plan; hidden: Hidden }) {
  const [joining, setJoining] = useState(plan.status === "Invited");
  if (plan.status === "Cancelled") return <section className="mx-auto max-w-xl py-10"><h1 className="text-[clamp(2.4rem,8vw,3.8rem)]">This invitation was cancelled.</h1><p className="mt-5 text-lg text-slate">Ask {short(plan.sponsor)} for a new one if you still need it.</p></section>;
  return joining ? <Accept plan={plan} onDone={() => setJoining(false)} /> : <Money plan={plan} hidden={hidden} />;
}
