# Borrowing design

Proposed, not built. Starts only after the refill app works end to end.

A sponsor locks BNB, borrows a hidden amount of cUSDC, repays, and gets the BNB back.

## Rules

- **Limit:** 40% of the BNB's dollar value at opening. The limit is public because the BNB is.
- **Amount:** encrypted. Asking for more than the limit lends zero.
- **Debt:** the amount the pool actually sent, plus a fixed 2% fee.
- **Term:** 30 days. No price liquidation. Testnet may use a shorter, labelled term.
- **Repay:** encrypted, in parts if wanted. Debt drops by the amount actually received.

## Settling

1. Anyone asks to settle. The contract stores one encrypted bit, "is the debt zero?", and makes it publicly decryptable.
2. The proof is checked with `FHE.checkSignatures` against that stored handle, once.
3. Zero debt: the BNB goes back to the borrower.
4. Not zero and past the deadline: the debt amount is revealed, the pool takes that much BNB plus 5%, and **the rest goes
   back to the borrower**. Not zero before the deadline: nothing happens.

Revealing the debt on default is the price of returning the surplus. The app must say so before the borrower confirms.

## Risks to resolve before building

- The pool loses money if BNB falls by more than about 60% during a loan.
- The BNB price needs a live oracle on BSC testnet. Check the feed address on-chain, and reject stale or zero prices.
- A repayment between asking and settling must invalidate the old bit.
- Who supplies the pool. On testnet, we do, and the app says so.
- Borrowing and funding from one address links them publicly.
