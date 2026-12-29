<p><img src="brand/logo.svg" alt="Covertide" height="48"></p>

**Borrow privately, keep your people covered.**

Covertide lets someone support family with confidential stablecoins on BNB Chain. A sponsor funds a pot, the recipient
sets a private floor, and a scheduled check refills the recipient when they run low. On-chain, a check that refills and
a check that does nothing look the same.

**Status:** the refill contract is written and passes local tests. It is not deployed and not audited. The app, the
refill bot and borrowing are not built yet.

## Who can see what

| Data | Public | Sponsor | Recipient |
| --- | --- | --- | --- |
| Pot | no | no | no |
| Pocket balance and floor | no | no | yes |
| Monthly cap | no | yes | no |
| Single refills | no | no | by watching their own pocket |
| Total refilled | no | once per period | by adding up what they saw |
| Payment amount | no | no | yes, and so does the payee |
| Addresses, sponsor-recipient link, payees, timing | yes | yes | yes |

Closing a plan early returns the pot, so the sponsor learns what was refilled since the last statement. Wrapping and
unwrapping the token are public amounts. Decryption relies on Zama's coprocessors and key management network.

## Run the contract tests

Needs Node 22, pnpm 10 and Foundry 1.5.1.

    pnpm install
    cd contracts && forge soldeer install && forge test

## Docs

[Decisions](docs/decisions.md) · [Design](docs/design.md) · [Borrowing design](docs/loan-design.md) · [Roadmap](docs/roadmap.md)
