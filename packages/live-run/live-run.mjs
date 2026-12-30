// One real plan on BSC testnet: encrypt, create and fund, accept, check, decrypt.
//
//   APP=0x... SPONSOR=0x... RECIPIENT=0x... node live-run.mjs
//   PLAN=1 ... to only repeat the decryption for a plan that already ran
import { randomInt } from "node:crypto";
import { parseEventLogs } from "viem";
import { client, encrypt, expect, fail, main, minedAt, need, plansAbi, readAt, sdkFor, send, timed, userDecrypt } from "./common.mjs";

const APP = need("APP");
const sponsor = { address: need("SPONSOR"), keystore: process.env.SPONSOR_ACCOUNT ?? "deployer" };
const recipient = { address: need("RECIPIENT"), keystore: process.env.RECIPIENT_ACCOUNT ?? "recipient" };
if (sponsor.address === recipient.address) fail("The sponsor and the recipient must be different wallets");
const sponsorSdk = sdkFor(sponsor);
const recipientSdk = sdkFor(recipient);

async function sendPlan() {
  // floor < cap < pot, so the first check must refill the pocket to exactly the floor
  const floor = BigInt(randomInt(10e6, 50e6));
  const cap = BigInt(randomInt(60e6, 100e6));
  const amount = BigInt(randomInt(150e6, 300e6));
  console.log("Encrypting");
  const s = await encrypt(sponsorSdk, APP, sponsor.address, cap, amount);
  const r = await encrypt(recipientSdk, APP, recipient.address, floor);
  const sent = await send("LiveRun", "run", [sponsor.keystore, recipient.keystore], {
    CAP: s.encryptedValues[0],
    AMOUNT: s.encryptedValues[1],
    SPONSOR_PROOF: s.inputProof,
    FLOOR: r.encryptedValues[0],
    RECIPIENT_PROOF: r.inputProof,
  });
  const logs = sent.flatMap((x) => x.logs).filter((l) => l.address.toLowerCase() === APP.toLowerCase());
  const events = parseEventLogs({ abi: plansAbi, logs });
  const block = (name) => events.find((e) => e.eventName === name).blockNumber;
  const created = events.find((e) => e.eventName === "PlanCreated");
  return {
    planId: created.args.planId,
    blocks: { cap: created.blockNumber, floor: block("PlanAccepted"), pocket: block("Checked") },
  };
}

await main(
  async () => {
    // Sign first, so that typing a password does not count as decryption time.
    await sponsorSdk.permits.grantPermit([APP]);
    await recipientSdk.permits.grantPermit([APP]);

    let run;
    if (process.env.PLAN) {
      const now = await client.getBlockNumber();
      run = { planId: BigInt(process.env.PLAN), blocks: { cap: now, floor: now, pocket: now } };
      console.log("Repeating only the decryption: the times count from now, not from mining");
    } else {
      run = await sendPlan();
    }
    const { planId, blocks } = run;
    console.log(`Plan ${planId}`);
    const request = { address: APP, abi: plansAbi, functionName: "handles", args: [planId] };
    const [, pocket, floor, cap] = await readAt(blocks.pocket, request);

    const pocketValue = await timed("pocket", await minedAt(blocks.pocket), userDecrypt(recipientSdk, APP, pocket));
    const floorValue = await timed("floor", await minedAt(blocks.floor), userDecrypt(recipientSdk, APP, floor));
    const capValue = await timed("cap", await minedAt(blocks.cap), userDecrypt(sponsorSdk, APP, cap));
    expect("recipient reads the pocket and it equals the floor", floorValue > 0n && pocketValue === floorValue);
    expect("sponsor reads the cap and it is above the floor", capValue > floorValue);

    // Only a refusal counts. Any other error proves nothing.
    const refusal = await userDecrypt(sponsorSdk, APP, pocket)().then(() => "decrypted", (e) => e.code ?? e.name);
    expect(`sponsor is refused the pocket (${refusal})`, refusal === "NOT_ENTITLED");
  },
  sponsorSdk,
  recipientSdk,
);
