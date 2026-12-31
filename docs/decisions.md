# Decisions

Taken 29 Dec 2026. Change one only by editing this file with the reason.

## Track and scope

- **Track:** Zama, Confidential Onchain Finance. One track only.
- **Network:** BSC testnet (chain 97), test tokens only. No mainnet or real-money claims.
- **Ships, all of it:** refills and borrowing cUSDC against BNB, as one product. The parts are in `build.md`.
- **Not in this version:** naira cash-out, native mobile app, several sponsors per plan, wallet recovery, AI features,
  borrowing BNB against cUSDC.

## Architecture

- **Monorepo:** pnpm workspaces. `contracts`, `packages/shared`, `packages/keeper`, `packages/live-run`, then `apps/web`.
- **Contracts:** `CoverPlans` and a separate `CoverLoans`. `CoverLoans` can only add money to a pot, through the same
  `fund` anyone can call. It can never take money out, so a loan bug cannot drain family pots. `CoverPlans` does not know
  that `CoverLoans` exists. *Changed 29 Dec: they used to never call each other, and the borrower funded the pot from
  their wallet. That cost a second encryption, 20 to 60 s on a phone, for no extra safety.*
- **One proof to start:** `createAndFund` takes the cap and the first deposit under one proof, for the same reason.
- **Anyone can add to a pot, only the sponsor gets it back.** The app says this before someone else adds money.
- **BNB price:** a Chainlink-style BNB/USD feed with 8 decimals. The candidate on BSC testnet is
  `0x2514895c72f50D8bd4B4F9b1110F0D6bD2c97526`. Read it on-chain before deploying. Prices older than a day are refused.
- **Lender:** one address supplies the loan pool and receives BNB from overdue loans. On testnet that is us. It cannot
  touch BNB behind a loan that is not overdue. *Changed 31 Dec after a review: the pool sets aside each loan's public
  limit, so neither the lender nor another borrower can work out a loan from the pool.*
- **No proxy, owner, pause or fee.** A bug means a new deployment and a clear notice in the app.
- **No database and no accounts.** The chain is the state. A table linking families to wallets would be a privacy risk.
- **Encryption wait:** measured on 29 Dec. The first encryption downloads about 4.6 MB and took 24 to 175 s on a laptop,
  the next ones 7 to 28 s. The app starts that download when the page opens, shows real progress and offers a retry.
- **Cross-origin isolation** on the app pages roughly thirds the proof time. It can break wallets that open in a popup,
  so test each wallet we list before turning it on.
- **App:** Next.js App Router, TypeScript, Tailwind, shadcn/ui, wagmi, viem, `@zama-fhe/react-sdk`. Encryption and
  decryption happen only in the browser.
- **Live-run script:** `packages/live-run` drives the deployed contract with `@zama-fhe/sdk` 3.10.0 and viem 2.58.16,
  pinned exactly. It is a private package and never ships in the app.
- **Borrowing limit in the app** is 2% under the contract's, so a small price move before the transaction lands cannot turn
  a loan into zero.
- **One flow for someone with only BNB:** the cover screen can create the plan and borrow into its pot in one go.
- **One reading permit** covers the token and both contracts, so the wallet asks for one signature per visit.
- **Finding plans and loans:** the contracts keep a list per person, and the app shows the newest 50 on each side. Spam
  can fill someone's list of invitations, but a plan always opens from its link.
- **Invite links** carry the address after a `#`, which browsers never send to our server.
- **Phone wallets:** the app works in a wallet's own browser. WalletConnect needs an outside account, so it is not in yet.
- **Local testing:** `pnpm chain:local` and `pnpm dev:local` run the app on real contracts with Zama's cleartext test
  stack. Nothing is encrypted there and the app says so. A production build cannot use it.
- **Keeper:** one TypeScript script on a schedule. It reads public plan data and calls `checkMany`, ten plans at a time.
  Anyone can also press "Check now", so the app does not depend on our bot.
- **Timing on testnet:** a check every 10 minutes and a one-day period, so people can see it work, and loans of
  one day. The app says so. The product setting is one check a day, a 30-day period and a 30-day loan.

## Security

- Credit only the amount a token transfer returns. ERC-7984 moves zero when a balance is short.
- Never revert, branch or emit on an encrypted outcome.
- Two values computed the same way in one transaction share a handle and its permissions. Every new stored handle needs
  a test that it is distinct from the others.
- `nonReentrant` on every function that calls the token.
- **Operator approval:** funding needs the sponsor to make the contract an operator on their cUSDC, which has no amount
  limit. The contract only ever pulls from `msg.sender`. The app asks for a one-hour expiry, not a long one.
- **Decryption permits:** ask on a click, name only our contracts, keep them short-lived. Never decrypt on page load.
- **Decrypted values and reading permits** stay in memory. Never in logs, URLs, analytics, error reports or browser
  storage. The SDK stores both by default, so the app gives it `MemoryStorage`. The cost is one signature per visit.
- **No third-party analytics or session replay** in the app.
- The keeper key holds a little test BNB for gas and has no rights in the contract.
- Private keys never enter the repo. Deploy with `cast wallet import`.
- Run `solidity-auditor` and `x-ray` before anyone outside the team uses a deployment. The first testnet deployment is
  an exception: test tokens only, no other users, cheap to replace. They are not an audit, so never say
  audited.

## Product and UX

- **Invites start with the recipient.** They open the app, connect and share a link that carries their address. The
  sponsor opens it and creates the plan. The contract needs that address, and this avoids typing one by hand.
- **Phone first,** because families will open links from WhatsApp.
- **Plain words:** floor, money left, pot, refill. Never handle, ciphertext, ACL or FHE in the main flow.
- **Every amount says who can see it.**
- **A payment that moved nothing is shown as failed,** by decrypting the amount in the `Paid` event. Money added to a pot
  is confirmed by decrypting the token's own transfer event.
- **Gas:** apply for sponsored gas. Until then, a small test-BNB drip for new users.
- **Honesty:** the app shows a testnet label, and lists what stays public.
