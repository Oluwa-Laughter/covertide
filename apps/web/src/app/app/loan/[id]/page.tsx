"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Loan } from "@/components/app/Loan";
import { Button, Note } from "@/components/app/ui";
import { useLoan } from "@/lib/loans";

function Missing() {
  return (
    <section className="mx-auto max-w-xl py-10">
      <h1 className="text-[clamp(2.4rem,8vw,3.8rem)]">There is no loan here.</h1>
      <Link href="/app" className="mt-8 inline-block font-semibold text-tide underline underline-offset-4">Go to your home screen</Link>
    </section>
  );
}

function View({ id }: { id: bigint }) {
  const { loan, isError, refetch } = useLoan(id);
  if (loan) return loan.status === "None" ? <Missing /> : <Loan loan={loan} />;
  if (!isError) return <p className="py-16 text-slate">Opening the loan</p>;
  return (
    <div className="grid justify-items-start gap-4 py-10">
      <Note tone="bad">This loan didn&rsquo;t load. Check your internet, then try again.</Note>
      <Button look="quiet" onClick={() => refetch()}>Try again</Button>
    </div>
  );
}

export default function LoanPage() {
  const { id } = useParams<{ id: string }>();
  return /^[1-9]\d{0,17}$/.test(id) ? <View id={BigInt(id)} /> : <Missing />;
}
