# What we are building

One product: borrow privately, and keep your people covered. Everything below ships together. There are no phases and no
optional parts.

A sponsor either holds cUSDC or locks BNB to borrow it. The money goes into a pot for someone they support. That person
sets a private floor, and checks refill them quietly when they run low. The sponsor repays and gets the BNB back.

| Part | What it does | State |
| --- | --- | --- |
| `CoverPlans` | Pots, floors, caps, refills, payments, statements | Written, 28 local tests. Not deployed |
| `CoverLoans` | Lock BNB, borrow cUSDC, repay, settle | Written, 27 local tests. Not deployed |
| Landing page | Explains the product with the tide scene | Built, not hosted |
| Recipient app | Share a link, accept, set a floor, see money left, pay | Not started |
| Sponsor app | Create a plan, add money, see the period total, change the cap, close | Not started |
| Borrow app | Lock BNB, borrow into a pot, repay, get the BNB back | Not started |
| Proof page | A refill and an empty check from the live chain, side by side | Not started |
| Refill bot | Runs the checks on a schedule | Not started |
| First-time help | Test cUSDC, gas, and what to do when something fails | Not started |
| Security and clean-up | Contract reviews, full test pass, privacy limits, docs | Last, before the video |

Update the State column in the same commit that changes it.

## Shipping

Everything is built, secured and cleaned up by 8 or 9 January. The demo video and X thread are done by 11 January, and we
submit on 11 or 12 January.

## Submission

Codebase, live app, BSC testnet deployment, contract and frontend code, documentation, three-minute video, X thread or
article, and a statement of what is encrypted and who can decrypt it.
