<p align="center"><img src="brand/banner.svg" alt="Covertide. Keep your people covered." width="100%"></p>

Covertide lets someone support family with confidential stablecoins on BNB Chain, using their own cUSDC or borrowing it
against BNB. A sponsor funds a pot, the recipient sets a private floor, and a scheduled check refills the recipient when
they run low. The chain does not show how much moved, or whether a check moved anything.

## Status

| Part | State |
| --- | --- |
| Refill contract, `CoverPlans` | [On BSC testnet](https://testnet.bscscan.com/address/0xd10A0fEc90775204AA9f0af7b99f89f6a6Eb97e5), tested there with real decryption. 32 local tests passing. Not audited |
| Landing page | Built. Runs locally, not hosted yet |
| Recipient and sponsor app | Built and tested on a local chain. Not yet tested on testnet with a real wallet |
| Refill bot | Built, 7 local tests passing. Dry run on testnet only: it starts sending once its key is set |
| Loan contract, `CoverLoans` | [On BSC testnet](https://testnet.bscscan.com/address/0xB7A020081950c5a146006E2611D6EF0E6f7f1140), tested there with real decryption. 32 local tests passing. Not audited |
| Borrow app | Built and tested on a local chain. Not yet tested on testnet with a real wallet |

## Who can see what

| Data | Public | Sponsor | Recipient |
| --- | --- | --- | --- |
| Pot | no | can work it out from deposits and totals | can work it out if it runs dry |
| Pocket balance | no | no | yes |
| Floor | no | can work it out from the first total if nothing was spent | yes |
| Cap per period | no | yes | can work it out if they reach it |
| Single refills | no | no | by watching their own pocket |
| Total refilled | no | once per period | by adding up what they saw |
| Payment amount | no | no | yes, and so does the payee |
| Addresses, sponsor-recipient link, payees, timing | yes | yes | yes |

For a loan:

| Data | Public | Borrower | Lender |
| --- | --- | --- | --- |
| Amount borrowed, debt, repayments | no | yes | only the total, from the fees, once every loan is closed |
| Debt still unpaid when an overdue loan is settled | yes | yes | yes |
| BNB locked, the most it could borrow, deadline, which pot it filled | yes | yes | yes |
| Whether a loan is fully repaid, after each repayment | yes | yes | yes |

Some things follow from the design:

- A check with no payment, deposit or floor change since the last one is known to have moved nothing. After any of those,
  the chain does not show whether it did.
- Closing a plan returns the pot, so the sponsor learns what was refilled since the last statement.
- A late loan reveals its unpaid debt, which hints at how much was borrowed and put into a pot.
- Tokens sent straight to `CoverPlans` are lost. Only `fund` credits a pot.

 Wrapping and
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
