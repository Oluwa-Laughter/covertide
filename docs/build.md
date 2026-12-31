# What we are building

One product: borrow privately, and keep your people covered. Everything below ships together. There are no phases and no
optional parts.

A sponsor either holds cUSDC or locks BNB to borrow it. The money goes into a pot for someone they support. That person
sets a private floor, and checks refill them quietly when they run low. The sponsor repays and gets the BNB back.

| Part | What it does | State |
| --- | --- | --- |
| `CoverPlans` | Pots, floors, caps, refills, payments, statements | First version tested on testnet. Fixed version has 32 local tests, not deployed |
| `CoverLoans` | Lock BNB, borrow cUSDC, repay, settle | First version tested on testnet. Fixed version has 32 local tests, not deployed |
| Landing page | Explains the product with the tide scene | Built, not hosted |
| Recipient app | Share a link, accept, set a floor, see money left, pay | Built, tested on a local chain. Not yet tested on testnet with a real wallet |
| Sponsor app | Create a plan, add money, see the period total, change the cap, close | Built, tested on a local chain. Not yet tested on testnet with a real wallet |
| Borrow app | Lock BNB, borrow into a pot, repay, get the BNB back, settle a late loan | Built, tested on a local chain. Not yet tested on testnet with a real wallet |
| Proof page | A refill and an empty check from the live chain, side by side | Not started |
| Refill bot | Runs the checks on a schedule | Built, 7 local tests, dry run on testnet. Needs its key before it sends |
| First-time help | Test cUSDC, gas, and what to do when something fails | Started: test cUSDC, a gas gift from the sponsor, retries |
| Security and clean-up | Contract reviews, full test pass, privacy limits, docs | Last, before the video |

Update the State column in the same commit that changes it.

## Tested on BSC testnet

Run on 30 December 2026 with `packages/live-run`. It decrypts for real and prints whether amounts match, never the amounts.
Both sources are verified on Sourcify. Not audited.

`CoverPlans` is at [`0xd10A0fEc90775204AA9f0af7b99f89f6a6Eb97e5`](https://testnet.bscscan.com/address/0xd10A0fEc90775204AA9f0af7b99f89f6a6Eb97e5).

- [deploy](https://testnet.bscscan.com/tx/0x060f245e2332c024d946ef47ac81e1a4d9a30b01df602ad04c8f1ba1d9dca816),
  [create and fund](https://testnet.bscscan.com/tx/0xf2c2ab75ef0195b2c78f84134aa59596ec103cd0d054f54be3621272dc7aee8d),
  [accept](https://testnet.bscscan.com/tx/0x4606b27b0b273fba2b9749e265acfb1a3fcc66f4bc23eb75818cc4f20fd8d870),
  [check](https://testnet.bscscan.com/tx/0x85cfd8936523e25ef6b9b669afefb9c3dbb74f905628ab08ebeca8dd8c5f5816)
- The check refilled the pocket to exactly the floor, read by the recipient. The sponsor read the cap and was refused the
  pocket.

`CoverLoans` is at [`0xB7A020081950c5a146006E2611D6EF0E6f7f1140`](https://testnet.bscscan.com/address/0xB7A020081950c5a146006E2611D6EF0E6f7f1140).

- [deploy](https://testnet.bscscan.com/tx/0x45805ae10392ae69768eb6bace4e933d83defc2ccbb6a45154f93d0e330b8e93),
  [borrow into the pot](https://testnet.bscscan.com/tx/0xab583251e8db05565be0c5acfd19978935eb498fcb00b2c05e68add33ae67ba3),
  [repay part](https://testnet.bscscan.com/tx/0x9094fc49f7d259fa7bad615cba5d709057c1b70618991fb975d984b51c4310fd),
  [repay the rest](https://testnet.bscscan.com/tx/0xde82979686dba0b9eb06558339ae28ba82c92392319239ca37973c2ade4dedee),
  [release](https://testnet.bscscan.com/tx/0xfd2d53d17dab0aa2e9890d2cba24b9a327b0d19cfb6fa05003d67c7ac4f1bc17)
- The debt was the loan plus 2%. The public answer was false after part of it and true after the rest, and its proof
  released all the BNB.

Each value was readable 13 to 27 seconds after its transaction was mined, on the first try. The script reads one value at a
time, so the longer times include waiting for the ones before. The app has to show that wait.

## Waiting to be deployed

The addresses above run the first version. The code in this repo is newer, with the fixes from the 31 December review:
limits set aside in the pool, a price fixed when a loan is called late, a cap change that counts before acceptance,
payments the recipient can read, the date a statement covers, and a list of plans and loans per person. The app needs
the new version.

## Shipping

Everything is built, secured and cleaned up by 8 or 9 January. The demo video and X thread are done by 11 January, and we
submit on 11 or 12 January.

## Submission

Codebase, live app, BSC testnet deployment, contract and frontend code, documentation, three-minute video, X thread or
article, and a statement of what is encrypted and who can decrypt it.
