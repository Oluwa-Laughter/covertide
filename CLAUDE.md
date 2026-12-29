# Covertide

Private borrowing and family support on BNB Chain, built with Zama FHE for the BNB Privacy Hackathon (Zama track).
A sponsor funds a pot with their own cUSDC or by borrowing against BNB, the recipient sets a hidden floor, and scheduled checks refill them without showing whether a
refill happened.

Read before working: `docs/decisions.md` always, `docs/design.md` for UI, `docs/loan-design.md` for borrowing,
`docs/build.md` for the parts of the product. Decisions are settled. If one looks wrong, say so and stop. Do not work around it.

## Skills

- Any FHE Solidity or client code: `zama-protocol` first, then `zama-solidity` or `zama-typescript`
- Landing page: `awwwards`, the `gsap-*` skills. App motion: `emil-design-eng`, `choreograph`, `gestures`
- React: `react-best-practices`. UI review: `web-design-guidelines`, `jury`. Browser tests: `webapp-testing`
- Before anyone else uses a deployment: `solidity-auditor`, `x-ray`. Before submitting: `ethglobal-judge`

`docs/design.md` wins over any skill's taste.

## Commands

- `pnpm dev` for the web app
- `pnpm install`, then `cd contracts && forge soldeer install`
- `pnpm test:contracts` and `pnpm fmt`
- `pnpm abi` after every contract change

## Rules

1. This is a real product, not a demo. Refills and borrowing both ship. Work only on the task you are given.
2. Never fake a result. No mock balances, simulated transactions or timers that pretend to be confirmations. If
   something is not built, the UI does not show it.
3. Contract changes need tests, including who can decrypt each stored handle and that handles are distinct.
4. Never log, store or send a decrypted value.
5. No owner, pause, proxy or admin function.
6. No new dependency, service or database without asking.
7. Never commit keys or `.env`. Never ask for a private key.
8. Say "tested on testnet" or "not audited". Never "secure", "anonymous" or "audited".
9. Keep `README.md` status and `docs/build.md` true in the same commit as the work.
10. Small commits with plain messages, straight to `main`. No AI attribution or co-author lines.

## Done means

Works on BSC testnet with a real wallet, on a phone-sized screen, with the failure case handled and the tests green.

## How we work

Plans and decisions are made outside this session, then given to you as a task. Pull first. Do that task, prove it with
real output, commit, push and stop. Report what you ran, the transaction links and anything that surprised you. Do not
start the next task or widen the current one.
