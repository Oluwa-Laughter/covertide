# Borrowing design

Built in `contracts/src/CoverLoans.sol` with 27 local tests. Tested on testnet, not audited. Ships with the refill
app as one product.

A sponsor locks BNB, borrows a hidden amount of cUSDC, repays, and gets the BNB back. The money can
go straight into a pot they sponsor, or to their wallet.

## Rules

- **Limit:** 40% of the BNB's dollar value at opening. The limit is public because the BNB is.
- **Amount:** encrypted. Asking for more than the limit lends zero.
- **Debt:** the amount the pool actually sent, plus a fixed 2% fee.
- **Term:** 30 days. No price liquidation. Testnet may use a shorter, labelled term.
- **Repay:** encrypted, in parts if wanted. Never takes more than the debt. Debt drops by the
  amount actually received.

## Getting the BNB back

1. Every repayment also asks one question, "is the debt zero?", and makes only that yes or no public.
2. If the answer is yes, anyone can submit it with its proof to `release`, and the BNB goes to the borrower.
3. The debt has a new handle after each repayment, so an old answer no longer matches the stored question.
4. A loan that lent nothing (over the limit, or an empty pool) can be asked and released straight away.

## When a loan is late

1. After the deadline the borrower can still repay until somebody calls `askOverdue`. That stops repayments and reveals
   the remaining debt.
2. `settleOverdue` checks the amount against its proof. The lender gets the debt plus 5% in BNB at the price of that
   moment, and **the rest goes back to the borrower**. If the debt was zero, the borrower gets everything.

Revealing the debt is the price of returning the surplus. The app must say so before the borrower confirms.

If a wallet refuses BNB, the amount waits in the contract for its owner to `claim`, so nobody can block a settlement.

## Known risks

- The lender loses money if BNB falls by more than about 59% during a loan. There is no price liquidation.
- If the price feed stops for good, an overdue loan with debt cannot settle. A loan with no debt still can. There is no
  admin to replace the feed, by choice.
- Whoever calls `settleOverdue` picks the moment, and so the price.
- Borrowing and funding from one address links them publicly, and borrowing into a pot names the pot.
