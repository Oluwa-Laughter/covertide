import type { Metadata } from "next";
import { Frame } from "@/components/app/Frame";

export const metadata: Metadata = { title: "Your plans | Covertide", robots: { index: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Frame>{children}</Frame>;
}
