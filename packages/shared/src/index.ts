export { coverLoansAbi, coverPlansAbi } from "./abi";

export const BSC_TESTNET_ID = 97;

/** Zama's confidential test USDC on BSC testnet. */
export const CUSDC = "0xbD875FBC6048461f703691793049Da082CeF9e78" as const;
/** The public test USDC that wraps into it. */
export const USDC_MOCK = "0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc" as const;

/** Deployed on BSC testnet and tested there. Never put an address here that has not been deployed. */
export const COVER_PLANS = "0xd10A0fEc90775204AA9f0af7b99f89f6a6Eb97e5" as const;
export const COVER_LOANS = "0xB7A020081950c5a146006E2611D6EF0E6f7f1140" as const;
