import { COVER_LOANS, COVER_PLANS, CUSDC, USDC_MOCK } from "@covertide/shared";
import type { Address } from "viem";
import { bscTestnet, foundry } from "viem/chains";

/** Development only: a chain started with `contracts/local.sh`. A production build can never use it. */
export const LOCAL = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_CHAIN === "1";

export const chain = LOCAL ? foundry : bscTestnet;
export const RPC = LOCAL
  ? "http://127.0.0.1:8545"
  : (process.env.NEXT_PUBLIC_BSC_TESTNET_RPC ?? "https://bsc-testnet-rpc.publicnode.com");

export const PLANS: Address = LOCAL ? "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0" : COVER_PLANS;
export const LOANS: Address = LOCAL ? "0x5FC8d32690cc91D4c39d9d3abcBD16989F875707" : COVER_LOANS;
export const TOKEN: Address = LOCAL ? "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512" : CUSDC;
export const USDC: Address = LOCAL ? "0x5FbDB2315678afecb367f032d93F642f64180aa3" : USDC_MOCK;

/** One permission covers these and nothing else. */
export const READABLE: Address[] = [TOKEN, PLANS, LOANS];

export const txLink = (hash: string) => (LOCAL ? undefined : `https://testnet.bscscan.com/tx/${hash}`);
