// Shared by the live runs on BSC testnet. Keys stay in Foundry's keystore: forge sends the transactions and cast signs
// the decryption permits, and both ask for the password themselves. Decrypted values are compared, never printed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, serializeTypedData, toFunctionSelector } from "viem";
import { toAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export const RPC = process.env.RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const CONTRACTS = new URL("../../contracts/", import.meta.url).pathname;
const transport = http(RPC, { timeout: 30_000, retryCount: 6, retryDelay: 500 });
export const client = createPublicClient({ chain: bscTestnet, transport });

const KNOWN = [
  "mint(address,uint256)",
  "approve(address,uint256)",
  "wrap(address,uint256)",
  "setOperator(address,uint48)",
  "createAndFund(address,bytes32,bytes32,bytes)",
  "accept(uint256,bytes32,bytes)",
  "check(uint256)",
  "borrow(uint256,bytes32,bytes)",
  "repay(uint256,bytes32,bytes)",
  "release(uint256,bytes)",
];
const names = new Map(KNOWN.map((f) => [toFunctionSelector(f), f.split("(")[0]]));

export function fail(message) {
  console.error(message);
  process.exit(1);
}

export const need = (name) => getAddress(process.env[name] ?? fail(`Set ${name} to an address`));

let failed = false;
/** Prints yes or no, never the values. */
export function expect(what, ok) {
  console.log(`${ok ? "yes" : "NO "}  ${what}`);
  if (!ok) failed = true;
}

export function sdkFor({ address, keystore }) {
  const never = async () => {
    throw new Error("Only decryption permits are signed here");
  };
  const account = toAccount({
    address,
    signMessage: never,
    signTransaction: never,
    signTypedData: async (data) => {
      console.log(`Signing a one-day decryption permit with "${keystore}"`);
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
      publicClient: client,
      walletClient: createWalletClient({ account, chain: bscTestnet, transport }),
      storage: new MemoryStorage(),
      relayers: { [chain.id]: node() },
      permitTTL: 1,
    }),
  );
}

/** Encrypting downloads about 5 MB and sends nothing on-chain, so it is safe to retry on a poor connection. */
export async function encrypt(sdk, contractAddress, userAddress, ...values) {
  for (let attempt = 1; ; attempt++) {
    try {
      const inputs = values.map((value) => ({ value, type: "euint64" }));
      return await sdk.encrypt({ values: inputs, contractAddress, userAddress });
    } catch (error) {
      if (attempt === 8) throw error;
      console.log(`  encryption failed (${error.code ?? error.name}), trying again`);
      await sleep(3_000);
    }
  }
}

/** Runs one function of a forge script and returns what the chain says about each transaction it sent. */
export async function send(script, sig, keystores, env) {
  const file = `${CONTRACTS}broadcast/${script}.s.sol/97/${sig}-latest.json`;
  const started = Date.now();
  let error;
  try {
    execFileSync(
      "forge",
      [
        ...["script", `script/${script}.s.sol`, "--sig", `${sig}()`, "--rpc-url", RPC, "--broadcast", "--slow"],
        ...["--legacy", "--with-gas-price", "0.1gwei", "--gas-estimate-multiplier", "200"],
        ...keystores.flatMap((k) => ["--accounts", k]),
      ],
      { cwd: CONTRACTS, stdio: "inherit", env: { ...process.env, ...env } },
    );
  } catch (e) {
    error = e;
  }
  const sent = [];
  if (existsSync(file) && statSync(file).mtimeMs >= started) {
    // Forge can pair a hash with the wrong call in this file, so take only the hashes and ask the chain for the rest.
    for (const { hash } of JSON.parse(readFileSync(file, "utf8")).transactions) {
      if (!hash) continue;
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 }).catch(() => undefined);
      const { input } = await client.getTransaction({ hash }).catch(() => ({ input: "0x" }));
      const name = names.get(input.slice(0, 10)) ?? "send gas money";
      console.log(`${name}: ${receipt?.status ?? "NO RECEIPT SEEN"} https://testnet.bscscan.com/tx/${hash}`);
      sent.push({ name, ...receipt });
    }
  }
  if (error || sent.some((r) => r.status !== "success")) {
    throw new Error("Sending stopped part-way. Check the links above on the chain before sending anything again");
  }
  return sent;
}

/** Public RPC nodes can lag behind a receipt, so read at a block and wait until the node has it. */
export async function readAt(blockNumber, request) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await client.readContract({ ...request, blockNumber });
    } catch (error) {
      if (attempt === 10) throw error;
      await sleep(1_000);
    }
  }
}

export async function minedAt(blockNumber) {
  return Number((await client.getBlock({ blockNumber })).timestamp) * 1000;
}

/** Coprocessors compute after the transaction is mined, so early tries may fail. Prints the time, not the value. */
export async function timed(what, mined, decrypt) {
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      const value = await decrypt();
      const s = (from) => ((Date.now() - from) / 1000).toFixed(1);
      console.log(`Decrypted ${what}: ${s(mined)} s after mining, ${s(started)} s after asking, ${attempt} tries`);
      return value;
    } catch (error) {
      if (attempt === 60 || error.code === "SIGNING_FAILED" || error.code === "SIGNING_REJECTED") throw error;
      console.log(`  ${what} not ready (${error.code ?? error.name})`);
      await sleep(2_000);
    }
  }
}

export const userDecrypt = (sdk, contractAddress, handle) => async () =>
  (await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress }]))[handle];

/** The encryption workers would keep Node running, so exit on purpose. */
export async function main(run, ...sdks) {
  try {
    await run();
    console.log(failed ? "FAILED: see the lines marked NO" : "All checks passed");
  } catch (error) {
    failed = true;
    console.error(`Failed: ${error.code ?? error.name}: ${error.message}`);
  }
  for (const sdk of sdks) sdk.terminate();
  process.exit(failed ? 1 : 0);
}

export const loansAbi = parseAbi([
  "function limitFor(uint256) view returns (uint64)",
  "function claimable(address) view returns (uint256)",
  "function loanInfo(uint256) view returns (address borrower, uint64 dueAt, uint8 status, uint256 collateral, bytes32 debt, bytes32 cleared)",
  "event Borrowed(uint256 indexed loanId, address indexed borrower, uint256 indexed planId, uint256 collateral, uint64 limit, uint64 dueAt)",
]);
export const plansAbi = parseAbi([
  "function handles(uint256) view returns (bytes32 pot, bytes32 pocket, bytes32 floor, bytes32 cap, bytes32 nextCap, bytes32 room, bytes32 statement)",
  "function planInfo(uint256) view returns (address sponsor, address recipient, uint8 status, uint64 nextCheck, uint64 periodEnd, uint64 statementEnd)",
  "event PlanCreated(uint256 indexed planId, address indexed sponsor, address indexed recipient)",
  "event PlanAccepted(uint256 indexed planId)",
  "event Checked(uint256 indexed planId)",
]);
