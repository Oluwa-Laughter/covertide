type Link = { name?: string; code?: unknown; message?: string; shortMessage?: string; cause?: unknown };

function chainOf(error: unknown): Link[] {
  const links: Link[] = [];
  let at = error as Link | undefined;
  while (at && typeof at === "object" && links.length < 8) {
    links.push(at);
    at = at.cause as Link | undefined;
  }
  return links;
}

export class Plain extends Error {}

export function isRejection(error: unknown) {
  return chainOf(error).some((e) => e.code === 4001 || /UserRejected|SigningRejected/.test(e.name ?? "") || /user (rejected|denied)/i.test(e.message ?? ""));
}

/** Says what happened and what to do, in words anyone can use. Never includes an amount. */
export function explain(error: unknown): string {
  if (error instanceof Plain) return error.message;
  const links = chainOf(error);
  const text = links.map((e) => `${e.name ?? ""} ${e.shortMessage ?? e.message ?? ""}`).join(" ");
  if (isRejection(error)) return "You closed the request in your wallet. Nothing was sent.";
  if (/insufficient funds|exceeds the balance of the account/i.test(text)) return "This wallet needs a little test BNB to pay the network fee.";
  if (/TooEarly/.test(text)) return "The next check isn't due yet.";
  if (/BadPrice/.test(text)) return "The BNB price is out of date, so this can't go ahead yet. Try again later.";
  if (/PoolTooSmall/.test(text)) return "The lending pool doesn't have room for this right now. Lock less BNB, or try again later.";
  if (/NothingToBorrow/.test(text)) return "That is too little BNB to borrow against.";
  if (/NotDue/.test(text)) return "This loan isn't late yet.";
  if (/WrongStatus/.test(text)) return "This has changed since you opened it. Reload the page and look again.";
  if (/NotEntitled/.test(text)) return "This wallet isn't allowed to read that amount.";
  if (/AccountChanged/.test(text)) return "Your wallet switched accounts. Start again with the account you want.";
  if (/timed? ?out|fetch|network|connection|HTTP|RateLimit|Relayer/i.test(text)) return "The connection dropped. Check your internet, then try again.";
  return links.find((e) => e.shortMessage)?.shortMessage ?? "Something went wrong. Try again.";
}
