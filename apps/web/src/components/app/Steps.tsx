"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { txLink } from "@/lib/chain";
import type { Phase, useRun } from "@/lib/run";
import { Button, Note } from "./ui";

const SAYS: Record<Phase, string> = {
  waiting: "",
  encrypting: "Hiding the amount on this device",
  retrying: "Connection dropped. Trying again",
  wallet: "Confirm in your wallet",
  mining: "Waiting for the network",
  reading: "Checking the result",
  done: "Done",
  failed: "Stopped",
};

function Seconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums" aria-hidden>{seconds}s</span>;
}

/** What is really happening, step by step. Nothing here moves on a timer except the elapsed seconds. */
export function Steps({ job, onDone, doneLabel = "Done" }: { job: ReturnType<typeof useRun>; onDone: () => void; doneLabel?: string }) {
  const active = job.views.find((v) => !["waiting", "done"].includes(v.phase));
  return (
    <div>
      <ol className="grid gap-1">
        {job.views.map((view) => {
          const busy = !["waiting", "done", "failed"].includes(view.phase);
          return (
            <li key={view.label} className="flex gap-4 py-2.5">
              <span
                aria-hidden
                className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-200 ${view.phase === "done" ? "border-tide bg-tide" : view.phase === "failed" ? "border-ember" : busy ? "border-tide" : "border-deep/20"}`}
              >
                {view.phase === "done" && (
                  <motion.svg viewBox="0 0 12 12" className="size-3.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <motion.path d="M2 6.5 4.8 9 10 3.2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.22 }} />
                  </motion.svg>
                )}
                {busy && <span className="size-2.5 rounded-full bg-tide motion-safe:animate-pulse" />}
              </span>
              <div className="min-w-0">
                <p className={`font-semibold ${view.phase === "waiting" ? "text-slate" : ""}`}>{view.label}</p>
                <AnimatePresence mode="wait" initial={false}>
                  {view.phase !== "waiting" && (
                    <motion.p key={view.phase} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="flex flex-wrap gap-x-3 text-base text-slate">
                      <span>{SAYS[view.phase]}</span>
                      {busy && view.phase !== "wallet" && <Seconds key={view.phase} />}
                      {view.hash && txLink(view.hash) && (
                        <a href={txLink(view.hash)} target="_blank" rel="noreferrer" className="font-medium text-tide underline underline-offset-4">View transaction</a>
                      )}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">{job.finished ? "All done" : active ? `${active.label}: ${SAYS[active.phase]}` : ""}</p>
      {(active?.phase === "encrypting" || active?.phase === "retrying") && (
        <div className="mt-4"><Note>The first time takes the longest, often a minute or more on a phone. Keep this page open.</Note></div>
      )}
      {job.error && <div className="mt-4"><Note tone="bad">{job.error}</Note></div>}
      <div className="mt-6 flex flex-wrap gap-3">
        {job.finished && <Button onClick={onDone}>{doneLabel}</Button>}
        {job.error && !job.running && (
          <>
            <Button onClick={job.retry} disabled={!job.ready}>Try again</Button>
            <Button look="quiet" onClick={job.reset}>Start over</Button>
          </>
        )}
      </div>
    </div>
  );
}
