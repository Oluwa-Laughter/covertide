// One real loan on BSC testnet, from a pool the lender has already supplied: lock BNB, borrow into a pot, repay in two parts, get the BNB back.
// It reads where the loan stands from the chain, so it can carry on with a loan that stopped half-way.
//
//   LOANS=0x... SPONSOR=0x... PLAN=1 node loan-run.mjs
//   LOAN=1 ... to carry on with that loan instead of opening one
import { randomInt } from "node:crypto";
import { parseEther, parseEventLogs, zeroHash } from "viem";
import { client, encrypt, expect, fail, loansAbi, main, minedAt, need, readAt, sdkFor, send, timed, userDecrypt } from "./common.mjs";

const LOANS = need("LOANS");
const sponsor = { address: need("SPONSOR"), keystore: process.env.SPONSOR_ACCOUNT ?? "deployer" };
const COLLATERAL = parseEther("0.01");
const OPEN = 1;
const SETTLED = 3;
const sdk = sdkFor(sponsor);

const forge = async (sig, env) => (await send("LoanLiveRun", sig, [sponsor.keystore], env)).at(-1);
const info = async (loanId, block) => {
  const request = { address: LOANS, abi: loansAbi, functionName: "loanInfo", args: [loanId] };
  const [borrower, , status, collateral, debt, cleared] = await readAt(block, request);
  return { borrower, status, collateral, debt, cleared };
};

async function open() {
  if (!process.env.PLAN) fail("Set PLAN to a plan you sponsor");
  const request = { address: LOANS, abi: loansAbi, functionName: "limitFor", args: [COLLATERAL] };
  const limit = Number(await client.readContract(request));
  const amount = BigInt(randomInt(Math.floor(limit * 0.4), Math.floor(limit * 0.8)));
  console.log("Encrypting the loan");
  const e = await encrypt(sdk, LOANS, sponsor.address, amount);
  const receipt = await forge("open", {
    COLLATERAL: String(COLLATERAL),
    AMOUNT: e.encryptedValues[0],
    PROOF: e.inputProof,
  });
  const [borrowed] = parseEventLogs({ abi: loansAbi, eventName: "Borrowed", logs: receipt.logs });
  // Nobody can read the pot. The contract builds the debt from what the pot received, so the debt is the evidence.
  return { loanId: borrowed.args.loanId, block: receipt.blockNumber, expected: amount + (amount * 200n) / 10_000n };
}

async function repay(loanId, amount) {
  console.log("Encrypting a repayment");
  const e = await encrypt(sdk, LOANS, sponsor.address, amount);
  const receipt = await forge("repay", { LOAN: String(loanId), AMOUNT: e.encryptedValues[0], PROOF: e.inputProof });
  return receipt.blockNumber;
}

const readDebt = async (what, loan, block) => timed(what, await minedAt(block), userDecrypt(sdk, LOANS, loan.debt));
const readAnswer = async (what, loan, block) => {
  const ask = () => sdk.decryption.decryptPublicValues([loan.cleared]);
  const { clearValues, decryptionProof } = await timed(what, await minedAt(block), ask);
  const answer = Object.values(clearValues)[0];
  return { cleared: answer === true || answer === 1n, proof: decryptionProof };
};

await main(async () => {
  await sdk.permits.grantPermit([LOANS]);

  let block = await client.getBlockNumber();
  let loanId = process.env.LOAN && BigInt(process.env.LOAN);
  let expected;
  if (!loanId) ({ loanId, block, expected } = await open());
  let loan = await info(loanId, block);
  console.log(`Loan ${loanId}`);
  if (loan.borrower !== sponsor.address || loan.status !== OPEN) fail("Not an open loan of this wallet");

  let debt = await readDebt("debt", loan, block);
  if (expected) expect("the pot received the loan: debt equals it plus the 2% fee", debt === expected);
  if (debt === 0n && loan.cleared === zeroHash) fail("The loan lent nothing");

  if (loan.cleared === zeroHash) {
    const part = (debt * BigInt(randomInt(30, 70))) / 100n;
    block = await repay(loanId, part);
    loan = await info(loanId, block);
    const { cleared } = await readAnswer("public answer after part of it", loan, block);
    expect("after repaying part, the public answer is false", cleared === false);
    const left = await readDebt("debt after part of it", loan, block);
    expect("the debt fell by exactly that part", left === debt - part);
    debt = left;
  }
  if (debt > 0n) {
    block = await repay(loanId, debt);
    loan = await info(loanId, block);
  }
  const { cleared, proof } = await readAnswer("public answer after all of it", loan, block);
  expect("after repaying the rest, the public answer is true", cleared === true);
  if (!cleared) return;

  const receipt = await forge("release", { LOAN: String(loanId), PROOF: proof });
  const at = receipt.blockNumber;
  const balance = (blockNumber) => client.getBalance({ address: sponsor.address, blockNumber });
  const gas = receipt.gasUsed * receipt.effectiveGasPrice;
  const settled = await info(loanId, at);
  const claimable = { address: LOANS, abi: loansAbi, functionName: "claimable", args: [sponsor.address] };
  expect("the loan is settled", settled.status === SETTLED);
  expect("nothing is stuck waiting for a claim", (await readAt(at, claimable)) === 0n);
  expect("all the BNB came back", (await balance(at)) - (await balance(at - 1n)) + gas === loan.collateral);
}, sdk);
