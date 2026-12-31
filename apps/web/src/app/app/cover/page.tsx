"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAddress, isAddress, isAddressEqual, zeroAddress } from "viem";
import { useBalance as useGas, useConnection, usePublicClient } from "wagmi";
import { BorrowFields, useBorrow } from "@/components/app/BorrowFields";
import { Steps } from "@/components/app/Steps";
import { NeedsGas, TestMoney } from "@/components/app/TestMoney";
import { Amount, Button, Note, Share } from "@/components/app/ui";
import { explain } from "@/lib/errors";
import { dollars, every, parseDollars, short } from "@/lib/format";
import { coverByBorrowingSteps } from "@/lib/loans";
import { useBalance, useSettings } from "@/lib/plans";
import { useRun } from "@/lib/run";
import { coverSteps, GAS_GIFT } from "@/lib/steps";

export default function Cover() {
  const me = useConnection().address!;
  const client = usePublicClient()!;
  const settings = useSettings();
  const mine = useBalance(me);
  const myGas = useGas({ address: me });
  const job = useRun();
  const [who, setWho] = useState("");
  const [pot, setPot] = useState("");
  const [cap, setCap] = useState("");
  const [plan, setPlan] = useState<bigint>();
  const [borrowing, setBorrowing] = useState(false);
  const [text, setText] = useState({ lock: "", borrow: "" });
  const [loan, setLoan] = useState<bigint>();
  const loanState = useBorrow(me, text);
  const [fromLink, setFromLink] = useState(false);

  // The address travels after the #, which browsers never send to a server.
  useEffect(() => {
    const read = () => {
      const address = location.hash.slice(1);
      if (isAddress(address)) { setWho(getAddress(address)); setFromLink(true); }
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);

  const to = isAddress(who.trim()) ? getAddress(who.trim()) : undefined;
  const theirGas = useGas({ address: to, query: { enabled: !!to } });
  const gift = theirGas.data !== undefined && theirGas.data.value < GAS_GIFT / 2n;
  const self = !!to && isAddressEqual(to, me);
  const badWho = who && (!to || isAddressEqual(to, zeroAddress)) ? "That isn't a wallet address. Ask them for their Covertide link." : self ? "This is your own wallet. Ask the person you want to cover for their link." : undefined;
  const amount = parseDollars(pot);
  const limit = parseDollars(cap);
  const time = settings ? every(settings.period) : "period";
  const paidFor = borrowing ? loanState.ok : !!amount && mine.balance !== undefined && amount <= mine.balance;
  const ready = to && !badWho && limit && paidFor && theirGas.data && job.ready;

  if (job.finished && plan !== undefined)
    return (
      <section className="mx-auto max-w-xl py-6">
        <h1 className="text-[clamp(2.6rem,9vw,4.2rem)]">The pot is ready.</h1>
        <p className="mt-5 text-lg text-slate">Send them this link. They open it, choose their floor, and the plan starts. You can close it any time and take back what is left.</p>
        <div className="mt-8"><Share url={`${location.origin}/app/plan/${plan}`} text="I set up a Covertide plan for you." label="Send them the link" /></div>
        <Link href={`/app/plan/${plan}`} className="mt-8 inline-block font-semibold text-tide underline underline-offset-4">Open the plan</Link>
        {loan !== undefined && <Link href={`/app/loan/${loan}`} className="mt-8 ml-6 inline-block font-semibold text-tide underline underline-offset-4">Open your loan</Link>}
      </section>
    );

  if (job.views.length > 0)
    return (
      <section className="mx-auto max-w-xl py-6">
        <h1 className="mb-8 text-[clamp(2.4rem,8vw,3.6rem)]">Setting up the plan</h1>
        <Steps job={job} onDone={job.reset} />
        {plan !== undefined && job.error && <Link href={`/app/plan/${plan}`} className="mt-6 inline-block font-semibold text-tide underline underline-offset-4">The plan exists. Open it</Link>}
        {loan !== undefined && job.error && <Link href={`/app/loan/${loan}`} className="mt-6 ml-6 inline-block font-semibold text-tide underline underline-offset-4">Open your loan</Link>}
      </section>
    );

  return (
    <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_20rem] lg:gap-16">
      <div>
        <h1 className="text-[clamp(2.6rem,8vw,4.6rem)]">Cover someone</h1>
        <form
          className="mt-9 grid gap-8"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            job.start(borrowing ? coverByBorrowingSteps(client, to, limit, loanState.lock!, loanState.amount!, gift, setPlan, setLoan) : coverSteps(client, me, to, limit, amount!, gift, setPlan));
          }}
        >
          {fromLink && to && !badWho ? (
            <div>
              <p className="font-semibold">Who you are covering</p>
              <p className="mt-2 flex items-center gap-4 font-display text-3xl font-bold">{short(to)}
                <button type="button" className="min-h-11 font-sans text-base font-semibold text-tide underline underline-offset-4" onClick={() => setFromLink(false)}>Change</button>
              </p>
              <p className="mt-1 text-base text-slate">Make sure this matches the wallet they told you.</p>
            </div>
          ) : (
            <label className="block font-semibold">Their wallet address
              <span className="mt-1 block font-normal text-base text-slate">Easiest is to ask for their Covertide link and open it.</span>
              <input value={who} onChange={(e) => setWho(e.target.value)} spellCheck={false} autoComplete="off" placeholder="0x" aria-invalid={!!badWho} className="mt-2 w-full rounded-2xl border-2 border-deep/20 bg-white px-4 py-4 font-normal outline-none focus:border-tide" />
            </label>
          )}
          {badWho && <Note tone="bad">{badWho}</Note>}
          <fieldset>
            <legend className="font-semibold">Where the money comes from</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {([[false, "My private dollars"], [true, "Borrow against my BNB"]] as const).map(([value, name]) => (
                <label key={name} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-deep/15 bg-white px-4 has-checked:border-tide">
                  <input type="radio" name="from" checked={borrowing === value} onChange={() => setBorrowing(value)} className="size-5 accent-tide" />
                  <span className="font-semibold">{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {borrowing ? <BorrowFields text={text} onText={setText} state={loanState} /> : <Amount label="Put in the pot" hint="Hidden from them, though they can tell when it runs out. You get back whatever isn't used." value={pot} onText={setPot} max={mine.balance} problem="That is more than you have." />}
          <Amount label={`The most they can get each ${time}`} hint="Hidden from them, until they reach it." value={cap} onText={setCap} />
          {gift && !badWho && <Note>Their wallet has almost no test BNB, so this also sends them 0.002 for fees. That small transfer is public.</Note>}
          <NeedsGas balance={myGas.data?.value} />
          <div>
            <Button type="submit" disabled={!ready} className="w-full text-lg sm:w-auto">Create the plan</Button>
            {!borrowing && mine.balance === undefined && <p className="mt-3 text-base text-slate">Show your balance first, so we can check you have enough.</p>}
          </div>
        </form>
      </div>
      <aside hidden={borrowing} className="h-fit rounded-[2rem] bg-shallow/35 p-7 max-lg:order-first">
        <h2 className="text-xl">Your private dollars</h2>
        <p className="mt-2 font-display text-4xl font-bold">{mine.balance === undefined ? "Hidden" : dollars(mine.balance)}</p>
        <div className="mt-5 grid justify-items-start gap-3">
          {!mine.open && !mine.none && <Button onClick={mine.reveal} disabled={mine.asking || mine.checking}>{mine.asking ? "Confirm in your wallet" : "Show my balance"}</Button>}
          {mine.reading && <p className="text-base text-slate" role="status">Reading it for you</p>}
          {mine.error && <Note tone="bad">{explain(mine.error)}</Note>}
          <TestMoney />
        </div>
        <p className="mt-5 text-base text-slate">Only you can see this. It stays on this page and is forgotten when you leave.</p>
      </aside>
    </div>
  );
}
