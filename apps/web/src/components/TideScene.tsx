"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState } from "react";
import { Water } from "./Water";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const FAMILY = [
  { color: "#8cc9bc", offset: -12, height: 6, length: 380, speed: 0.6 },
  { color: "#0a7468", offset: 4, height: 6, length: 320, speed: -0.8 },
];
const PUBLIC = [
  { color: "#0c4450", offset: -12, height: 6, length: 380, speed: 0.6 },
  { color: "#0f5260", offset: 4, height: 6, length: 320, speed: -0.8 },
];

/** The story follows the contract: money below the floor is refilled up to the floor. */
const FLOOR = 20;
const LEVEL = (money: number) => 0.1 + (money / 60) * 0.8;
const STEPS = [
  { at: 0, title: "Ada starts the week with $46.", note: "Her floor is $20. Only she knows that number." },
  { at: 0.2, title: "She spends. A check runs, and nothing is needed.", note: "Checks run on a schedule, whatever happens." },
  { at: 0.57, title: "She is down to $12.", note: "She has not told anyone. She does not have to." },
  { at: 0.7, title: "The next check lifts her back to $20.", note: "Everyone else sees one more check. Same as the last." },
];
const CHECKS = [0.24, 0.4, 0.68];

export function TideScene() {
  const root = useRef<HTMLElement>(null);
  const money = useRef<HTMLSpanElement>(null);
  const family = useRef(LEVEL(FLOOR));
  const surface = useRef(0.5);
  const [step, setStep] = useState(STEPS.length - 1);
  const [checks, setChecks] = useState(CHECKS.length);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const ada = { money: 46 };
        const show = () => {
          family.current = LEVEL(ada.money);
          if (money.current) money.current.textContent = `$${Math.round(ada.money)}`;
        };
        show();
        const story = gsap
          .timeline({
            defaults: { ease: "none", onUpdate: show },
            scrollTrigger: {
              trigger: root.current,
              start: "top top",
              end: "+=320%",
              pin: true,
              scrub: 0.6,
              onUpdate: ({ progress }) => {
                setStep(STEPS.findLastIndex((s) => progress >= s.at));
                setChecks(CHECKS.filter((c) => progress >= c).length);
              },
            },
          })
          .to(ada, { money: 30, duration: 0.24 }, 0.06)
          .to(ada, { money: 12, duration: 0.24 }, 0.34)
          .to(ada, { money: FLOOR, duration: 0.1, ease: "power2.inOut" }, 0.68)
          .to({}, { duration: 0.22 }, 0.78);
        setStep(0);
        setChecks(0);
        return () => story.kill();
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="tide" className="relative grid h-svh grid-rows-2 overflow-hidden md:grid-cols-2 md:grid-rows-1" aria-label="What the family sees and what the public sees">
      <div className="relative bg-foam">
        <Water level={family} layers={FAMILY} lamp className="absolute inset-0 size-full" />
        <div className="absolute inset-x-0 border-t-2 border-dashed border-deep/45" style={{ bottom: `${LEVEL(FLOOR) * 100}%` }}>
          <span className="absolute right-4 bottom-1.5 rounded-full bg-foam px-3 py-0.5 text-sm font-semibold text-deep">Her floor, $20</span>
        </div>
        <div className="relative p-5 md:p-10">
          <h2 className="text-[clamp(1.35rem,2.6vw,2.4rem)]">What Ada sees</h2>
          <span ref={money} className="mt-1 block font-display text-[clamp(3.2rem,9vw,8.5rem)] leading-none font-bold tracking-tight tabular-nums">$20</span>
        </div>
      </div>

      <div className="relative bg-deep text-foam">
        <Water level={surface} layers={PUBLIC} className="absolute inset-0 size-full" />
        <div className="relative p-5 md:p-10">
          <h2 className="text-[clamp(1.35rem,2.6vw,2.4rem)]">What everyone else sees</h2>
          <ul className="mt-4 max-w-sm space-y-2" aria-live="off">
            {CHECKS.map((c, i) => (
              <li key={c} className={`flex justify-between rounded-xl bg-foam/10 px-4 py-2.5 font-medium transition-opacity duration-200 ${i < checks ? "opacity-100" : "opacity-0"}`}>
                <span>Check ran</span><span className="text-mist">amount hidden</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-5 md:bottom-10">
        <div className="grid w-full max-w-xl rounded-2xl bg-white px-6 py-4 text-deep shadow-[0_12px_40px_rgb(6_48_58/0.22)]">
          {STEPS.map((s, i) => (
            <div key={s.title} aria-hidden={i !== step} className={`col-start-1 row-start-1 transition-opacity duration-200 ${i === step ? "opacity-100" : "opacity-0"}`}>
              <p className="font-display text-xl leading-snug font-bold">{s.title}</p>
              <p className="text-slate">{s.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
