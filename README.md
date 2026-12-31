<p align="center"><img src="brand/banner.svg" alt="Covertide. Keep your people covered." width="100%"></p>

Covertide lets someone support family with confidential stablecoins on BNB Chain, using their own cUSDC or borrowing it
against BNB. A sponsor funds a pot, the recipient sets a private floor, and a scheduled check refills the recipient when
they run low. On-chain, a check that refills and
a check that does nothing look the same.

## Status

| Part | State |
| --- | --- |
| Refill contract, `CoverPlans` | [On BSC testnet](https://testnet.bscscan.com/address/0xd10A0fEc90775204AA9f0af7b99f89f6a6Eb97e5), tested there with real decryption. 28 local tests passing. Not audited |
| Landing page | Built. Runs locally, not hosted yet |
| Recipient and sponsor app | Built and tested on a local chain. Not yet tested on testnet with a real wallet |
| Refill bot | Built, 7 local tests passing. Dry run on testnet only: it starts sending once its key is set |
| Loan contract, `CoverLoans` | [On BSC testnet](https://testnet.bscscan.com/address/0xB7A020081950c5a146006E2611D6EF0E6f7f1140), tested there with real decryption. 27 local tests passing. Not audited |
| Borrow app | Built and tested on a local chain. Not yet tested on testnet with a real wallet |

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

For a loan:

| Data | Public | Borrower | Lender |
| --- | --- | --- | --- |
| Amount borrowed, debt, repayments | no | yes | can work out loan sizes from what is left in the pool |
| Debt still unpaid when an overdue loan is settled | yes | yes | yes |
| BNB locked, the most it could borrow, deadline, which pot it filled | yes | yes | yes |
| Whether a loan is fully repaid, after each repayment | yes | yes | yes |

Closing a plan early returns the pot, so the sponsor learns what was refilled since the last statement. Wrapping and
unwrapping the token are public amounts. Decryption relies on Zama's coprocessors and key management network.

## Run the web app

    pnpm install
    pnpm dev

To try it without test tokens, run `pnpm chain:local` in one terminal and `pnpm dev:local` in another. That uses the
real contracts with Zama's test stack, where nothing is encrypted.

## Run the contract tests

Needs Node 22, pnpm 10 and Foundry 1.5.1.

    pnpm install
    cd contracts && forge soldeer install && forge test

## Docs

[Decisions](docs/decisions.md) · [Design](docs/design.md) · [Borrowing design](docs/loan-design.md) · [What we are building](docs/build.md)
