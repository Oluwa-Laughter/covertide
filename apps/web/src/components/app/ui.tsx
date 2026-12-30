"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { parseDollars } from "@/lib/format";

const LOOKS = {
  main: "bg-tide text-white hover:bg-deep",
  quiet: "border-2 border-deep/20 text-deep hover:border-deep",
  danger: "border-2 border-ember/40 text-ember hover:border-ember",
};

export function Button({ look = "main", className = "", ...props }: ComponentProps<"button"> & { look?: keyof typeof LOOKS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-12 items-center justify-center rounded-full px-6 py-2.5 font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${LOOKS[look]} ${className}`}
    />
  );
}

/** A dollar amount. `onAmount` gets undefined until the text is a valid amount. */
export function Amount({ label, hint, value, onText, max, problem }: { label: string; hint?: ReactNode; value: string; onText: (text: string) => void; max?: bigint; problem?: string }) {
  const id = useId();
  const amount = parseDollars(value);
  const error = value && amount === undefined ? "Enter dollars and cents, like 25 or 25.50." : max !== undefined && amount !== undefined && amount > max ? problem : undefined;
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-1 text-base text-slate">{hint}</p>}
      <div className="mt-2 flex items-center rounded-2xl border-2 border-deep/20 bg-white px-4 transition-colors duration-200 focus-within:border-tide">
        <span aria-hidden className="font-display text-3xl font-bold text-slate">$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={`${hint ? `${id}-hint` : ""} ${error ? `${id}-error` : ""}`.trim() || undefined}
          className="w-full bg-transparent py-3 pl-2 font-display text-3xl font-bold outline-none placeholder:text-deep/25"
        />
      </div>
      {error && <p id={`${id}-error`} className="mt-2 text-base font-medium text-ember">{error}</p>}
    </div>
  );
}

/** Slides up on phones, sits in the middle on larger screens. Cannot be dismissed while something is being sent. */
export function Sheet({ title, open, locked, onClose, children }: { title: string; open: boolean; locked?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); if (!locked) onClose(); }}
      onClick={(e) => { if (e.target === ref.current && !locked) onClose(); }}
      className="sheet"
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id={id} className="text-3xl">{title}</h2>
          <button type="button" onClick={onClose} disabled={locked} className="-mt-1 -mr-2 min-h-11 rounded-full px-3 font-semibold text-slate hover:text-deep disabled:opacity-40">Close</button>
        </div>
        <div className="mt-5">{open && children}</div>
      </div>
    </dialog>
  );
}

export function Note({ children, tone = "calm" }: { children: ReactNode; tone?: "calm" | "bad" }) {
  return (
    <p role={tone === "bad" ? "alert" : undefined} className={`rounded-2xl px-4 py-3 text-base ${tone === "bad" ? "bg-ember/10 font-medium text-ember" : "bg-shallow/25 text-deep"}`}>
      {children}
    </p>
  );
}

export function Share({ url, text, label }: { url: string; text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
    }
  };
  const share = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ url, text });
    } catch (error) {
      if ((error as Error).name !== "AbortError") await copy();
    }
  };
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <Button onClick={share}>{label}</Button>
        <Button look="quiet" onClick={copy}><span aria-live="polite">{copied ? "Copied" : "Copy link"}</span></Button>
      </div>
      {failed && <p className="mt-3 text-base break-all text-slate select-all">{url}</p>}
    </div>
  );
}
