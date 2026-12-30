"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { Water } from "../Water";

const SEA = [
  { color: "#8cc9bc", offset: -14, height: 5, length: 420, speed: 0.4 },
  { color: "#0a7468", offset: 0, height: 5, length: 360, speed: -0.5 },
];
const TOP = 0.46; // water never climbs into the text

/** The balance as water. Without a `share` the surface sits still in the middle and says nothing about the amount. */
export function Tide({ share, floor, children }: { share?: number; floor?: number; children: ReactNode }) {
  const level = useRef(0.2);
  const still = useReducedMotion();
  const target = share === undefined ? 0.2 : 0.05 + Math.min(1, share) * (TOP - 0.05);

  useEffect(() => {
    if (still) {
      level.current = target;
      window.dispatchEvent(new Event("tide"));
      return;
    }
    const move = animate(level.current, target, { duration: 1.1, ease: [0.3, 0, 0.2, 1], onUpdate: (v) => { level.current = v; } });
    return () => move.stop();
  }, [target, still]);

  return (
    <div className="relative isolate min-h-[25rem] overflow-hidden rounded-[2rem] bg-[#dcece7]">
      <Water level={level} layers={SEA} className="absolute inset-0 -z-10 size-full" />
      {floor !== undefined && (
        <div className="absolute inset-x-0 -z-10 border-t-2 border-dashed border-deep/50" style={{ bottom: `${(0.05 + Math.min(1, floor) * (TOP - 0.05)) * 100}%` }}>
          <span className="absolute right-5 -translate-y-1/2 rounded-full bg-foam px-3 py-1 text-sm font-semibold">Your floor</span>
        </div>
      )}
      <div className="p-6 sm:p-8">{children}</div>
    </div>
  );
}
