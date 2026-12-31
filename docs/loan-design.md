# Borrowing design

Built in `contracts/src/CoverLoans.sol` with 32 local tests. Tested on testnet, not audited. Ships with the refill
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
4. A loan that lent nothing (over the limit) can be asked and released straight away.

## When a loan is late

1. After the deadline the borrower can still repay until somebody calls `askOverdue`. That stops repayments and reveals
   the remaining debt.
2. `settleOverdue` checks the amount against its proof. The lender gets the debt plus 5% in BNB at the price fixed in
   step 1, and **the rest goes back to the borrower**. If the debt was zero, the borrower gets everything.

Revealing the debt is the price of returning the surplus. The app must say so before the borrower confirms.

If a wallet refuses BNB, the amount waits in the contract for its owner to `claim`, so nobody can block a settlement.

## The pool

The lender supplies public dollars with `supply`, so the size of the pool is public. Each open loan sets aside its public
limit, not the hidden amount it really borrowed. That costs some capital, and buys two things:

- A loan inside its limit never fails because the pool is short. Before this, anyone could borrow just to see whether the
  money came through, and work out other people's loans from the answer.
- The lender can take out unreserved dollars at any time and learns nothing from it. Fees come out with `withdrawAll`,
  only when no loan is open. That shows the lender the total fees, and so the total lent, but no single loan if there was
  more than one.

## Known risks

- The lender loses money if BNB falls by more than about 59% during a loan. There is no price liquidation.
- If Zama's decryption service stopped for good, the BNB of every open loan would stay in the contract, repaid or not.
- The price for a late loan is fixed when someone calls `askOverdue`. Whoever calls it picks the moment, and the price can
  be up to a day old on testnet. If the feed is down, a loan cannot be called late, but can still be repaid.
- The owner of cUSDC can pause it or block an address. That could make a borrower late, or stop a plan from closing until
  it is lifted. There is no grace period for this.
- Someone with enough BNB can set aside the whole pool and stop new loans for a while. Their BNB is locked while they do.
- Borrowing and funding from one address links them publicly, and borrowing into a pot names the pot. If that loan is
  late, the unpaid amount hints at how much went in.
