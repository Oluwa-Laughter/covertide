"use client";

import { useEffect, useRef } from "react";

type Layer = { color: string; offset: number; height: number; length: number; speed: number };

/** Three layers of moving water. `level` is read every frame: 0 is empty, 1 is full. */
export function Water({ level, layers, lamp = false, className }: { level: { current: number }; layers: Layer[]; lamp?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let width = 0;
    let height = 0;

    const surface = (layer: Layer, x: number, t: number) => {
      const p = (x / layer.length) * Math.PI * 2 + t * layer.speed;
      return height * (1 - level.current) + layer.offset + layer.height * (Math.sin(p) + 0.35 * Math.sin(p * 2.1 + 1));
    };

    const draw = (ms: number) => {
      const t = still ? 1.5 : ms / 1000;
      ctx.clearRect(0, 0, width, height);
      layers.forEach((layer, i) => {
        if (lamp && i === layers.length - 1) {
          const x = width * 0.5;
          const r = Math.min(26, width * 0.07);
          ctx.fillStyle = "#ffc34d";
          ctx.beginPath();
          ctx.arc(x, surface(layer, x, t) - r * 0.45, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width + 8; x += 8) ctx.lineTo(x, surface(layer, x, t));
        ctx.lineTo(width, height);
        ctx.fill();
      });
      if (!still) frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (still) draw(0);
    };

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    // Draw only while on screen.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry!.isIntersecting) frame = requestAnimationFrame(draw);
    });
    seen.observe(canvas);
    // Without motion there are no frames, so redraw when the level changes.
    const redraw = () => { if (still) draw(0); };
    window.addEventListener("tide", redraw);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("tide", redraw);
    };
  }, [level, layers, lamp]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
