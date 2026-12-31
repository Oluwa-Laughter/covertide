"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useConnection, usePublicClient } from "wagmi";
import { BorrowFields, useBorrow } from "@/components/app/BorrowFields";
import { Steps } from "@/components/app/Steps";
import { NeedsGas } from "@/components/app/TestMoney";
import { Button } from "@/components/app/ui";
import { short } from "@/lib/format";
import { borrowSteps } from "@/lib/loans";
import { useMyPlans } from "@/lib/plans";
import { useRun } from "@/lib/run";

export default function Borrow() {
  const me = useConnection().address!;
  const client = usePublicClient()!;
  const { covering } = useMyPlans(me);
  const pots = covering.filter((p) => p.status === "Active" || p.status === "Invited");
  const [text, setText] = useState({ lock: "", borrow: "" });
  const [plan, setPlan] = useState(0n);
  const [loan, setLoan] = useState<bigint>();
  const state = useBorrow(me, text);
  const job = useRun();

  useEffect(() => {
    const id = location.hash.match(/^#plan-(\d{1,18})$/)?.[1];
    if (id) setPlan(BigInt(id));
  }, []);
  // A link can name a plan that has closed or belongs to someone else. Fall back to the wallet.
  const chosen = pots.some((p) => p.id === plan) ? plan : 0n;

  if (job.views.length > 0)
    return (
      <section className="mx-auto max-w-xl py-6">
        <h1 className="mb-8 text-[clamp(2.4rem,8vw,3.6rem)]">{job.finished ? "You have borrowed." : "Setting up your loan"}</h1>
        <Steps job={job} onDone={job.reset} doneLabel="Borrow again" />
        {loan !== undefined && !job.running && <Link href={`/app/loan/${loan}`} className="mt-6 inline-block font-semibold text-tide underline underline-offset-4">Open your loan</Link>}
      </section>
    );

  return (
    <section className="mx-auto max-w-xl">
      <h1 className="text-[clamp(2.6rem,8vw,4.6rem)]">Borrow without selling your BNB.</h1>
      <p className="mt-5 text-lg text-slate">Lock some BNB and borrow private dollars against it. People can see the BNB. They can&rsquo;t see how much you borrowed, though the lender can work it out from what is left in the pool.</p>
      <form className="mt-9 grid gap-8" onSubmit={(e) => { e.preventDefault(); if (state.ok) job.start(borrowSteps(client, () => chosen, state.lock!, state.amount!, setLoan)); }}>
        <BorrowFields text={text} onText={setText} state={state} />
        <fieldset>
          <legend className="font-semibold">Where it goes</legend>
          <div className="mt-3 grid gap-2">
            {[...pots.map((p) => ({ id: p.id, name: `The pot for ${short(p.recipient)}, plan ${p.id}` })), { id: 0n, name: "My wallet" }].map(({ id, name }) => (
              <label key={id.toString()} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-deep/15 bg-white px-4 has-checked:border-tide">
                <input type="radio" name="to" checked={chosen === id} onChange={() => setPlan(id)} className="size-5 accent-tide" />
                <span className="font-semibold">{name}</span>
              </label>
            ))}
          </div>
          {chosen !== 0n && <p className="mt-2 text-base text-slate">Everyone can see that this loan filled that pot, but not how much.</p>}
        </fieldset>
        <NeedsGas balance={state.spare === 0n ? 0n : undefined} />
        <Button type="submit" disabled={!state.ok || !job.ready} className="text-lg sm:justify-self-start">Lock BNB and borrow</Button>
      </form>
    </section>
  );
}
