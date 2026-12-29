const WAVE = "M60 60H32A28 28 0 1 1 56.72 18.85A22.32 22.32 0 1 0 24.26 48.59C34.50 56.59 46.00 60 60 60Z";

/** The C-shaped wave. `light` can be moved on its own through `lightRef`. */
export function Mark({ wave = "#06303a", className, lightRef }: { wave?: string; className?: string; lightRef?: React.Ref<SVGCircleElement> }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d={WAVE} fill={wave} />
      <circle ref={lightRef} cx="39.5" cy="33" r="9" fill="#ffc34d" />
    </svg>
  );
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark wave={onDark ? "#f1f7f4" : "#06303a"} className="size-9" />
      <span className="font-display text-[1.7rem] leading-none font-bold tracking-tight">covertide</span>
    </span>
  );
}
