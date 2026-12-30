"use client";

import { useState } from "react";
import { useConnection, usePublicClient } from "wagmi";
import { useRun } from "@/lib/run";
import { testMoneySteps } from "@/lib/steps";
import { Steps } from "./Steps";
import { Button, Sheet } from "./ui";

const AMOUNT = 500_000_000n;

export function TestMoney() {
  const [open, setOpen] = useState(false);
  const me = useConnection().address!;
  const client = usePublicClient()!;
  const job = useRun();
  const close = () => { setOpen(false); job.reset(); };
  return (
    <>
      <Button look="quiet" onClick={() => setOpen(true)}>Get $500 of test money</Button>
      <Sheet title="Get test money" open={open} locked={job.running} onClose={close}>
        {job.views.length > 0 ? (
          <Steps job={job} onDone={close} />
        ) : (
          <>
            <p className="text-slate">This makes $500 of test dollars and turns them private. Your wallet asks you to confirm three times. That first $500 is public, but what you do with it afterwards is not.</p>
            <Button className="mt-6" disabled={!job.ready} onClick={() => job.start(testMoneySteps(client, me, AMOUNT))}>Get test money</Button>
          </>
        )}
      </Sheet>
    </>
  );
}

/** Test BNB has to come from a faucet, so say so before a transaction fails. */
export function NeedsGas({ balance }: { balance?: bigint }) {
  if (balance === undefined || balance > 100_000_000_000_000n) return null;
  return (
    <p className="rounded-2xl bg-lamp/35 px-4 py-3 text-base">
      This wallet has almost no test BNB, which pays the network fee. Ask the person covering you to send some, or use{" "}
      <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">BNB Chain&rsquo;s faucet</a>.
    </p>
  );
}
