"use client";

import Link from "next/link";
import { useConnection } from "wagmi";
import { Button, Note, Share } from "@/components/app/ui";
import { bnb, short } from "@/lib/format";
import { useMyLoans } from "@/lib/loans";
import { useMyPlans, type Plan } from "@/lib/plans";

const SAYS = { None: "", Invited: "Waiting to be accepted", Active: "Active", Closed: "Closed", Cancelled: "Cancelled" };

type Row = { href: string; name: string; state: string };

function List({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-14">
      <h2 className="text-3xl">{title}</h2>
      <ul className="mt-5 border-t-2 border-deep">
        {rows.map((row) => (
          <li key={row.href} className="border-b border-deep/15">
            <Link href={row.href} className="flex min-h-18 items-center justify-between gap-4 py-4 hover:text-tide">
              <span>
                <span className="block font-display text-xl font-bold">{row.name}</span>
                <span className="text-base text-slate">{row.state}</span>
              </span>
              <span className="font-semibold">Open</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const planRow = (plan: Plan, who: string): Row => ({ href: `/app/plan/${plan.id}`, name: short(who), state: SAYS[plan.status] });

export default function Home() {
  const me = useConnection().address!;
  const { loading, failed, retry, covering, covered } = useMyPlans(me);
  const mine = useMyLoans(me);
  return (
    <>
      <h1 className="max-w-[14ch] text-[clamp(2.6rem,8vw,5rem)]">Who needs covering?</h1>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <section className="flex flex-col items-start rounded-[2rem] bg-deep p-7 text-foam sm:p-9">
          <h2 className="text-3xl">Someone I love</h2>
          <p className="mt-3 mb-7 text-mist">Set money aside. It reaches them when they run low, and the chain doesn&rsquo;t show how much moved.</p>
          <Link href="/app/cover" className="mt-auto inline-flex min-h-12 items-center rounded-full bg-foam px-6 font-semibold text-deep transition-colors duration-200 hover:bg-white">Cover someone</Link>
        </section>
        <section className="flex flex-col items-start rounded-[2rem] bg-shallow/35 p-7 sm:p-9">
          <h2 className="text-3xl">Me</h2>
          <p className="mt-3 mb-7 text-slate">Send this link to the person who wants to help. It carries your wallet address, so they don&rsquo;t have to type it.</p>
          <div className="mt-auto"><Share url={`${location.origin}/app/cover#${me}`} text="Here is my Covertide link." label="Share my link" /></div>
        </section>
      </div>
      <section className="mt-5 flex flex-wrap items-center justify-between gap-6 rounded-[2rem] border-2 border-deep/15 p-7 sm:p-9">
        <div className="max-w-xl">
          <h2 className="text-3xl">Need the money first?</h2>
          <p className="mt-3 text-slate">Borrow private dollars against your BNB, without selling it.</p>
        </div>
        <Link href="/app/borrow" className="inline-flex min-h-12 items-center rounded-full bg-tide px-6 font-semibold text-white transition-colors duration-200 hover:bg-deep">Borrow against BNB</Link>
      </section>
      {loading && <p className="mt-14 text-slate">Looking for your plans</p>}
      {(failed || mine.failed) && (
        <div className="mt-14 grid justify-items-start gap-4">
          <Note tone="bad">Some of your plans or loans didn&rsquo;t load. Check your internet, then try again.</Note>
          <Button look="quiet" onClick={() => { retry(); mine.retry(); }}>Try again</Button>
        </div>
      )}
      <List title="People you cover" rows={covering.map((p) => planRow(p, p.recipient))} />
      <List title="Covered by" rows={covered.map((p) => planRow(p, p.sponsor))} />
      <List title="Your loans" rows={mine.loans.map((l) => ({ href: `/app/loan/${l.id}`, name: `${bnb(l.collateral)} locked`, state: { None: "", Open: "Open", Overdue: "Being settled", Settled: "Settled" }[l.status] }))} />
    </>
  );
}
