"use client";

import dynamic from "next/dynamic";

// Wallets and encryption only exist in the browser, so nothing under /app renders on the server.
const Shell = dynamic(() => import("./Shell"), { ssr: false, loading: () => <p className="wrap py-10 text-slate">Loading</p> });

export const Frame = ({ children }: { children: React.ReactNode }) => <Shell>{children}</Shell>;
