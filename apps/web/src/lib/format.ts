import { formatUnits, parseUnits } from "viem";

const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const MAX_AMOUNT = 1_000_000_000_000n; // $1m, far above any test amount and far below the 64-bit limit

/** Rounds down, so nobody is shown money they do not have. */
export function dollars(amount: bigint) {
  return `$${number.format(Number(formatUnits(amount / 10_000n, 2)))}`;
}

/** Rounds up, so nobody is told they owe less than they do. */
export const owed = (amount: bigint) => dollars(centsUp(amount));
export const centsUp = (amount: bigint) => ((amount + 9_999n) / 10_000n) * 10_000n;

export const bnb = (wei: bigint) => `${Number(formatUnits(wei, 18)).toLocaleString("en-US", { maximumFractionDigits: 5 })} BNB`;

export function parseBnb(text: string): bigint | undefined {
  const clean = text.trim();
  return /^\d{1,4}(\.\d{0,6})?$/.test(clean) ? parseUnits(clean, 18) : undefined;
}

export const day = (seconds: number) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(seconds * 1000);

/** Whole or two-decimal dollars only. Returns undefined for anything else. */
export function parseDollars(text: string): bigint | undefined {
  const clean = text.trim().replace(/^\$/, "").replaceAll(",", "");
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(clean)) return undefined;
  const amount = parseUnits(clean, 6);
  return amount > MAX_AMOUNT ? undefined : amount;
}

export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

export function until(seconds: number, now: number) {
  const left = seconds - now;
  if (left <= 0) return "now";
  if (left < 90) return "in about a minute";
  if (left < 5400) return `in ${Math.round(left / 60)} minutes`;
  if (left < 129_600) return `in ${Math.round(left / 3600)} hours`;
  return `in ${Math.round(left / 86_400)} days`;
}

export function every(seconds: number) {
  if (seconds % 86_400 === 0) return seconds === 86_400 ? "day" : `${seconds / 86_400} days`;
  if (seconds % 3600 === 0) return seconds === 3600 ? "hour" : `${seconds / 3600} hours`;
  return seconds === 60 ? "minute" : `${seconds / 60} minutes`;
}
