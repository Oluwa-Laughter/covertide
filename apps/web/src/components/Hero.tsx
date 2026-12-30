"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import Link from "next/link";
import { useRef } from "react";
import { Logo, Mark } from "./Logo";
import { Water } from "./Water";

gsap.registerPlugin(useGSAP);

const SEA = [
  { color: "#8cc9bc", offset: -26, height: 9, length: 620, speed: 0.45 },
  { color: "#0a7468", offset: -4, height: 10, length: 520, speed: -0.6 },
  { color: "#06303a", offset: 22, height: 7, length: 700, speed: 0.8 },
];

export const REPO = "https://github.com/Oluwa-Laughter/covertide";

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const light = useRef<SVGCircleElement>(null);
  const level = useRef(0.62);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        level.current = 0;
        gsap.set("[data-rise]", { visibility: "visible" });
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .to(level, { current: 0.62, duration: 1.8, ease: "power2.inOut" })
          .from("[data-wave]", { yPercent: 105, rotation: 14, transformOrigin: "50% 100%", duration: 1.5 }, 0.5)
          .from(light.current, { y: 40, scale: 0, transformOrigin: "50% 50%", duration: 0.9, ease: "back.out(1.6)" }, 1.35)
          .from("[data-line]", { yPercent: 110, duration: 0.95, stagger: 0.1 }, 0.55)
          .from("[data-soft]", { opacity: 0, y: 14, duration: 0.7, stagger: 0.08 }, 1.15)
          .to(light.current, { y: -2.4, duration: 2.4, ease: "sine.inOut", repeat: -1, yoyo: true });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <header ref={root} className="relative flex min-h-svh flex-col overflow-hidden">
      <nav className="wrap relative z-10 flex items-center justify-between py-6" aria-label="Main">
        <a href="#top" aria-label="Covertide home"><Logo /></a>
        <Link href="/app" className="inline-flex min-h-11 items-center rounded-full border-2 border-deep px-5 font-semibold transition-colors duration-200 hover:bg-deep hover:text-foam">
          Open the app
        </Link>
      </nav>

      <div id="top" className="wrap relative z-10 grow pt-[clamp(1.5rem,5svh,4rem)] pb-[42svh] sm:pt-[3svh] sm:pb-[24svh]">
        <h1 className="max-w-[11ch] text-[clamp(3.1rem,min(7.6vw,11.8svh),7.4rem)]">
          {["When they", "run low, the", "tide comes in."].map((line) => (
            <span key={line} className="block overflow-hidden pb-[0.1em]">
              <span data-rise data-line className="block whitespace-nowrap">{line}</span>
            </span>
          ))}
        </h1>
        <p data-rise data-soft className="mt-5 max-w-[34rem] text-[clamp(1.1rem,1.5vw,1.3rem)] text-slate">
          Covertide tops up someone you love when their money drops below a line only they know. On-chain, a refill and an
          ordinary check look the same.
        </p>
        <a data-rise data-soft href="#tide" className="mt-8 inline-block rounded-full bg-tide px-7 py-3.5 text-lg font-semibold text-white transition-colors duration-200 hover:bg-deep">
          See how it stays quiet
        </a>
      </div>

      <div className="pointer-events-none absolute right-[-9vw] bottom-[calc(20svh-1.4vw)] w-[42vw] max-w-[44rem] sm:right-[2vw] sm:bottom-[calc(14.5svh-2vw)] sm:w-[40vw]">
        <div data-rise data-wave><Mark className="w-full overflow-visible" lightRef={light} /></div>
      </div>
      <Water level={level} layers={SEA} className="pointer-events-none absolute inset-x-0 bottom-0 h-[38svh] w-full sm:h-[27svh]" />
    </header>
  );
}
