"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { cleartext, MemoryStorage } from "@zama-fhe/sdk";
import { type FheChain, bscTestnet as zamaBsc, hardhat as zamaLocal } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Chain } from "viem";
import { createConfig, http, useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain, WagmiProvider } from "wagmi";
import { injected } from "wagmi/connectors";
import { chain, LOCAL, RPC } from "@/lib/chain";
import { explain } from "@/lib/errors";
import { short } from "@/lib/format";
import { Logo } from "../Logo";
import { Button, Note } from "./ui";

const wagmi = createConfig({ chains: [chain as Chain], connectors: [injected()], transports: { [chain.id]: http(RPC, { batch: true, retryCount: 4 }) } });

// Decrypted amounts and reading permissions live in memory only. A reload forgets both.
const storage = new MemoryStorage();
const network: FheChain = LOCAL
  ? {
      ...zamaLocal,
      network: RPC,
      // Foundry's test stack signs under other addresses than the SDK's Hardhat preset.
      gatewayChainId: 100733346448153,
      verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721",
      verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297",
    }
  : { ...zamaBsc, network: RPC };
const zama = createZamaConfig({
  wagmiConfig: wagmi,
  chains: [network],
  relayers: { [network.id]: LOCAL ? cleartext() : web() },
  storage,
  permitStorage: storage,
  permitTTL: 1,
});
const queries = new QueryClient();

function Account() {
  const { address } = useConnection();
  const { mutate: disconnect } = useDisconnect();
  if (!address) return null;
  return (
    <button type="button" onClick={() => disconnect({})} className="group min-h-11 rounded-full border-2 border-deep/15 px-4 text-base font-semibold hover:border-deep">
      <span className="group-hover:hidden group-focus-visible:hidden">{short(address)}</span>
      <span className="hidden group-hover:inline group-focus-visible:inline">Disconnect</span>
    </button>
  );
}

function Connect() {
  const all = useConnectors();
  // Most wallets announce themselves by name. Some phone wallets only offer the older, nameless way.
  const named = all.filter((c) => c.id !== "injected");
  const connectors = named.length > 0 ? named : "ethereum" in window ? all : [];
  const { mutate: connect, isPending, error } = useConnect();
  const [copied, setCopied] = useState(false);
  return (
    <section className="mx-auto max-w-xl py-10">
      <h1 className="text-[clamp(2.6rem,9vw,4.2rem)]">Connect your wallet to start.</h1>
      <p className="mt-5 text-lg text-slate">Covertide runs on BNB Chain&rsquo;s test network. It uses test money, so nothing here has real value.</p>
      {connectors.length > 0 ? (
        <div className="mt-8 grid gap-3">
          {connectors.map((connector) => (
            <Button key={connector.uid} look="quiet" disabled={isPending} onClick={() => connect({ connector, chainId: chain.id })} className="justify-start gap-4 bg-white text-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {connector.icon && <img src={connector.icon} alt="" className="size-7 rounded-lg" />}
              {connector.id === "injected" ? "This browser's wallet" : connector.name}
            </Button>
          ))}
        </div>
      ) : (
        <div className="mt-8 grid gap-4">
          <Note>This browser has no wallet in it. On a phone, open your wallet app, find its browser, and paste this page&rsquo;s link there. On a computer, install a wallet such as MetaMask.</Note>
          <Button
            onClick={() => navigator.clipboard.writeText(location.href).then(() => setCopied(true), () => setCopied(false))}
            className="justify-self-start"
          >
            {copied ? "Link copied" : "Copy this page's link"}
          </Button>
        </div>
      )}
      {error && <div className="mt-4"><Note tone="bad">{explain(error)}</Note></div>}
    </section>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const { address, chainId, status } = useConnection();
  const { mutate: change, isPending, error } = useSwitchChain();
  if (status === "reconnecting" || (status === "connecting" && !address)) return <p className="py-16 text-slate">Opening your wallet</p>;
  if (!address) return <Connect />;
  if (chainId !== chain.id)
    return (
      <section className="mx-auto max-w-xl py-10">
        <h1 className="text-[clamp(2.4rem,8vw,3.8rem)]">Your wallet is on another network.</h1>
        <p className="mt-5 text-lg text-slate">Covertide uses {chain.name}.</p>
        <Button className="mt-8" disabled={isPending} onClick={() => change({ chainId: chain.id })}>Switch network</Button>
        {error && <div className="mt-4"><Note tone="bad">{explain(error)}</Note></div>}
      </section>
    );
  // A new key clears every amount on screen when the account changes.
  return <div key={address}>{children}</div>;
}

export default function Shell({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmi}>
      <QueryClientProvider client={queries}>
        <ZamaProvider config={zama}>
          <div className="flex min-h-svh flex-col">
            <header className="wrap flex items-center justify-between py-5">
              <Link href="/app" aria-label="Covertide, your plans"><Logo /></Link>
              <Account />
            </header>
            <main className="wrap grow pt-4 pb-20"><Gate>{children}</Gate></main>
            <footer className="wrap border-t border-deep/10 py-6 text-base text-slate">
              {LOCAL ? "Local test chain. Amounts are not encrypted here." : "BNB Chain testnet. Test tokens only. Not audited."}
            </footer>
          </div>
        </ZamaProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
