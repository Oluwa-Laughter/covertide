export { coverLoansAbi, coverPlansAbi } from "./abi";

export const BSC_TESTNET_ID = 97;

/** Zama's confidential test USDC on BSC testnet. */
export const CUSDC = "0xbD875FBC6048461f703691793049Da082CeF9e78" as const;
/** The public test USDC that wraps into it. */
export const USDC_MOCK = "0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc" as const;

/** Set after the first real deployment. Never put an address here that has not been deployed. */
export const COVER_PLANS: `0x${string}` | undefined = undefined;
export const COVER_LOANS: `0x${string}` | undefined = undefined;
