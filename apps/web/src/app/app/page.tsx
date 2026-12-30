"use client";

import Link from "next/link";
import { useConnection } from "wagmi";
import { Button, Note, Share } from "@/components/app/ui";
import { short } from "@/lib/format";
import { useMyPlans, type Plan } from "@/lib/plans";

const SAYS = { None: "", Invited: "Waiting to be accepted", Active: "Active", Closed: "Closed", Cancelled: "Cancelled" };

function List({ title, plans, who }: { title: string; plans: Plan[]; who: (plan: Plan) => string }) {
  if (plans.length === 0) return null;
  return (
    <section className="mt-14">
      <h2 className="text-3xl">{title}</h2>
      <ul className="mt-5 border-t-2 border-deep">
        {plans.map((plan) => (
          <li key={plan.id.toString()} className="border-b border-deep/15">
            <Link href={`/app/plan/${plan.id}`} className="flex min-h-18 items-center justify-between gap-4 py-4 hover:text-tide">
              <span>
                <span className="block font-display text-xl font-bold">{who(plan)}</span>
                <span className="text-base text-slate">{SAYS[plan.status]}</span>
              </span>
              <span className="font-semibold">Open</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Home() {
  const me = useConnection().address!;
  const { loading, failed, retry, covering, covered } = useMyPlans(me);
  return (
    <>
      <h1 className="max-w-[14ch] text-[clamp(2.6rem,8vw,5rem)]">Who needs covering?</h1>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <section className="flex flex-col items-start rounded-[2rem] bg-deep p-7 text-foam sm:p-9">
          <h2 className="text-3xl">Someone I love</h2>
          <p className="mt-3 mb-7 text-mist">Set money aside. It reaches them when they run low, and nobody watching the chain can tell when.</p>
          <Link href="/app/cover" className="mt-auto inline-flex min-h-12 items-center rounded-full bg-foam px-6 font-semibold text-deep transition-colors duration-200 hover:bg-white">Cover someone</Link>
        </section>
        <section className="flex flex-col items-start rounded-[2rem] bg-shallow/35 p-7 sm:p-9">
          <h2 className="text-3xl">Me</h2>
          <p className="mt-3 mb-7 text-slate">Send this link to the person who wants to help. It carries your wallet address, so they don&rsquo;t have to type it.</p>
          <div className="mt-auto"><Share url={`${location.origin}/app/cover#${me}`} text="Here is my Covertide link." label="Share my link" /></div>
        </section>
      </div>
      {loading && <p className="mt-14 text-slate">Looking for your plans</p>}
      {failed && (
        <div className="mt-14 grid justify-items-start gap-4">
          <Note tone="bad">Your plans didn&rsquo;t load. Check your internet, then try again.</Note>
          <Button look="quiet" onClick={retry}>Try again</Button>
        </div>
      )}
      <List title="People you cover" plans={covering} who={(p) => short(p.recipient)} />
      <List title="Covered by" plans={covered} who={(p) => short(p.sponsor)} />
    </>
  );
}
