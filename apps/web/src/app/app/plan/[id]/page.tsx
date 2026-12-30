"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { isAddressEqual } from "viem";
import { useConnection } from "wagmi";
import { Recipient } from "@/components/app/Recipient";
import { Sponsor } from "@/components/app/Sponsor";
import { Button, Note } from "@/components/app/ui";
import { usePlan } from "@/lib/plans";

function Missing({ title, text }: { title: string; text: string }) {
  return (
    <section className="mx-auto max-w-xl py-10">
      <h1 className="text-[clamp(2.4rem,8vw,3.8rem)]">{title}</h1>
      <p className="mt-5 text-lg text-slate">{text}</p>
      <Link href="/app" className="mt-8 inline-block font-semibold text-tide underline underline-offset-4">Go to your plans</Link>
    </section>
  );
}

function View({ id }: { id: bigint }) {
  const me = useConnection().address!;
  const { plan, hidden, isError, refetch } = usePlan(id);
  if (!plan || !hidden)
    return isError ? (
      <div className="grid justify-items-start gap-4 py-10">
        <Note tone="bad">This plan didn&rsquo;t load. Check your internet, then try again.</Note>
        <Button look="quiet" onClick={() => refetch()}>Try again</Button>
      </div>
    ) : <p className="py-16 text-slate">Opening the plan</p>;
  if (plan.status === "None") return <Missing title="There is no plan here." text="Check the link, or ask the person who sent it for a new one." />;
  if (isAddressEqual(plan.recipient, me)) return <Recipient plan={plan} hidden={hidden} />;
  if (isAddressEqual(plan.sponsor, me)) return <Sponsor plan={plan} hidden={hidden} />;
  return <Missing title="This plan is between two other wallets." text="If it is yours, switch your wallet to the account that was invited." />;
}

export default function PlanPage() {
  const { id } = useParams<{ id: string }>();
  if (!/^[1-9]\d{0,17}$/.test(id)) return <Missing title="There is no plan here." text="Check the link, or ask the person who sent it for a new one." />;
  return <View id={BigInt(id)} />;
}
