// One real plan on BSC testnet: encrypt, fund, accept, check, decrypt.
// Keys stay in Foundry's keystore: forge sends the transactions and cast signs the decryption permits, and both ask
// for the password themselves. Amounts are random and are never printed, only whether they add up.
//
//   APP=0x... SPONSOR=0x... RECIPIENT=0x... node live-run.mjs
//   PLAN=1 ... to only repeat the decryption for a plan that already ran
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, parseAbiItem, serializeTypedData } from "viem";
import { toAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const RPC = process.env.RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const CONTRACTS = process.env.CONTRACTS_DIR ?? new URL("../../contracts", import.meta.url).pathname;
const need = (name) => getAddress(process.env[name] ?? fail(`Set ${name} to an address`));
const APP = need("APP");
const sponsor = { address: need("SPONSOR"), keystore: process.env.SPONSOR_ACCOUNT ?? "deployer" };
const recipient = { address: need("RECIPIENT"), keystore: process.env.RECIPIENT_ACCOUNT ?? "recipient" };
if (sponsor.address === recipient.address) fail("The sponsor and the recipient must be different wallets");

const transport = http(RPC);
const publicClient = createPublicClient({ chain: bscTestnet, transport });
const abi = parseAbi([
  "function handles(uint256) view returns (bytes32 pot, bytes32 pocket, bytes32 floor, bytes32 cap, bytes32 nextCap, bytes32 room, bytes32 statement)",
]);
const planCreated = parseAbiItem(
  "event PlanCreated(uint256 indexed planId, address indexed sponsor, address indexed recipient)",
);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function sdkFor({ address, keystore }) {
  const never = async () => {
    throw new Error("Only decryption permits are signed here");
  };
  const account = toAccount({
    address,
    signMessage: never,
    signTransaction: never,
    signTypedData: async (data) => {
      console.log(`Signing a decryption permit with "${keystore}"`);
      return execFileSync("cast", ["wallet", "sign", "--data", serializeTypedData(data), "--account", keystore], {
        stdio: ["inherit", "pipe", "inherit"],
        encoding: "utf8",
      }).trim();
    },
  });
  const chain = { ...zamaBscTestnet, network: RPC };
  return new ZamaSDK(
    createConfig({
      chains: [chain],
      publicClient,
      walletClient: createWalletClient({ account, chain: bscTestnet, transport }),
      storage: new MemoryStorage(),
      relayers: { [chain.id]: node() },
      permitTTL: 1,
    }),
  );
}

const sponsorSdk = sdkFor(sponsor);
const recipientSdk = sdkFor(recipient);

async function sendPlan() {
  // floor < cap < pot, so the first check must refill the pocket to exactly the floor
  const floor = BigInt(randomInt(10e6, 50e6));
  const cap = BigInt(randomInt(60e6, 100e6));
  const amount = BigInt(randomInt(150e6, 300e6));
  const encrypt = (sdk, userAddress, ...values) =>
    sdk.encrypt({ values: values.map((value) => ({ value, type: "euint64" })), contractAddress: APP, userAddress });

  console.log("Encrypting");
  const s = await encrypt(sponsorSdk, sponsor.address, cap, amount);
  const r = await encrypt(recipientSdk, recipient.address, floor);

  const fromBlock = await publicClient.getBlockNumber();
  console.log("Sending transactions");
  execFileSync(
    "forge",
    [
      ...["script", "script/LiveRun.s.sol", "--rpc-url", RPC, "--broadcast", "--slow"],
      ...["--legacy", "--with-gas-price", "0.1gwei", "--gas-estimate-multiplier", "200"],
      ...["--accounts", sponsor.keystore, "--accounts", recipient.keystore],
    ],
    {
      cwd: CONTRACTS,
      stdio: "inherit",
      env: {
        ...process.env,
        CAP: s.encryptedValues[0],
        AMOUNT: s.encryptedValues[1],
        SPONSOR_PROOF: s.inputProof,
        FLOOR: r.encryptedValues[0],
        RECIPIENT_PROOF: r.inputProof,
      },
    },
  );
  const args = { sponsor: sponsor.address, recipient: recipient.address };
  const logs = await publicClient.getLogs({ address: APP, event: planCreated, args, fromBlock });
  return logs.at(-1)?.args.planId ?? fail("No PlanCreated event found");
}

/** Coprocessors compute after the transaction is mined, so the first tries may be too early. */
async function decrypt(sdk, ...handles) {
  const inputs = handles.map((encryptedValue) => ({ encryptedValue, contractAddress: APP }));
  for (let attempt = 1; ; attempt++) {
    try {
      const clear = await sdk.decryption.decryptValues(inputs);
      return handles.map((h) => clear[h]);
    } catch (error) {
      if (attempt === 10 || error.code === "SIGNING_FAILED" || error.code === "SIGNING_REJECTED") throw error;
      console.log(`Not ready yet (${error.code ?? error.name}), trying again in 15 s`);
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  }
}

try {
  const planId = process.env.PLAN ? BigInt(process.env.PLAN) : await sendPlan();
  const h = await publicClient.readContract({ address: APP, abi, functionName: "handles", args: [planId] });
  const [, pocket, floor, cap] = h;
  console.log(`Plan ${planId}. Decrypting as the recipient`);
  const [pocketValue, floorValue] = await decrypt(recipientSdk, pocket, floor);
  const refilled = floorValue > 0n && pocketValue === floorValue;
  console.log(`Recipient decrypted the pocket and the floor. Pocket was refilled to the floor: ${refilled ? "yes" : "NO"}`);

  console.log("Decrypting as the sponsor");
  const [capValue] = await decrypt(sponsorSdk, cap);
  console.log(`Sponsor decrypted the cap. Floor is under the cap: ${floorValue < capValue ? "yes" : "NO"}`);
  if (!refilled) process.exitCode = 1;
} catch (error) {
  console.error(`Failed: ${error.code ?? error.name}: ${error.message}`);
  process.exitCode = 1;
} finally {
  sponsorSdk.terminate();
  recipientSdk.terminate();
  process.exit(); // the encryption workers would keep Node running
}
