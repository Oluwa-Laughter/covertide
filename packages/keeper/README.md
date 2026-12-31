# Refill bot

Runs the checks that are due on `CoverPlans`, once, then exits. GitHub Actions starts it about every 10 minutes
(`.github/workflows/keeper.yml`). It reads public plan data, checks a plan only because it is due, and never decrypts
anything. Anyone can also check a plan from the app, so nothing depends on this bot alone.

## Try it

From the repo root, after `pnpm install`. Needs Node 22.18 or newer.

    DRY_RUN=1 pnpm --filter @covertide/keeper start
    pnpm --filter @covertide/keeper test

A dry run sends nothing and needs no key. `RPC_URL` changes the node it talks to.

## Set it up

Use a new wallet that holds nothing but a little test BNB. The key has no rights in the contract, so the most a thief
could take is that gas money. Never reuse the deployer or a personal wallet.

1. Create the wallet in your own terminal, not inside an AI chat or a screen share. This prints an address and a private
   key, and saves neither:

       cast wallet new

2. Send the address some tBNB. The bot stops when it holds less than 0.002.

3. Add the key as a repository secret. Run this in the repo and paste the key when it asks. It stays out of your shell
   history:

       gh secret set KEEPER_KEY

   Never put the key in a chat, an issue or a file in this repo. Then clear the terminal. GitHub never shows a secret
   again, so if you lose the key, make a new wallet and set the secret again.

4. Start one run by hand and read its log:

       gh workflow run keeper.yml
       gh run list --workflow keeper.yml

Until the secret exists, each run says so and finishes without doing anything. To stop the bot, run
`gh workflow disable keeper.yml`, or remove the secret with `gh secret delete KEEPER_KEY`.

## What it costs

One check uses about 330,000 gas, which is 0.000033 tBNB at 0.1 gwei. A plan checked every 10 minutes uses about 0.005
tBNB a day.

## When something goes wrong

- **A plan fails its simulation:** the log names it, the rest of its group is checked one by one, and the run ends red.
- **No receipt within two minutes:** the run stops and does not send again. Look at the printed link first. If the
  transaction does go through later, the next run sees that the plan is no longer due.
- **Late runs:** GitHub can delay or skip scheduled runs when it is busy. The contract keeps its own schedule, so a late
  check is fine and missed ones are not repeated.
- **Runs stopped by themselves:** GitHub turns off schedules in public repos after 60 days without activity. Turn it back
  on with `gh workflow enable keeper.yml`.
