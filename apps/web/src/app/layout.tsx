import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const gabarito = localFont({ src: "./fonts/gabarito.woff2", variable: "--font-gabarito", weight: "400 900" });
const figtree = localFont({ src: "./fonts/figtree.woff2", variable: "--font-figtree", weight: "300 900" });

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: "Covertide: keep your people covered",
  description: "Quietly top up someone you love when they run low. On BNB Chain, a refill and an empty check look the same.",
};
export const viewport: Viewport = { themeColor: "#f1f7f4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${gabarito.variable} ${figtree.variable}`} suppressHydrationWarning>
      <body>
        {/* Marks that scripts run, so nothing stays hidden without them. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
        {children}
      </body>
    </html>
  );
}
