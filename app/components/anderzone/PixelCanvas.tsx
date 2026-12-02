"use client";

import { useEffect, useRef } from "react";
import type { PixelBuf } from "@/lib/anderzone/art/pixel";

type Props = {
  /** Called to produce the image. Re-run whenever `deps` change. */
  render: () => PixelBuf;
  deps: readonly unknown[];
  scale?: number;
  /** Optional crop, in art pixels. */
  crop?: { x: number; y: number; w: number; h: number };
  label?: string;
  className?: string;
};

/** Draws code-generated pixel art into a canvas, scaled up without smoothing. */
export default function PixelCanvas({ render, deps, scale = 3, crop, label, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const buf = render();
    const area = crop ?? { x: 0, y: 0, w: buf.w, h: buf.h };
    canvas.width = area.w;
    canvas.height = area.h;
    canvas.style.width = `${area.w * scale}px`;
    canvas.style.height = `${area.h * scale}px`;
    const context = canvas.getContext("2d");
    if (!context) return;
    const image = context.createImageData(buf.w, buf.h);
    image.data.set(buf.data);
    context.clearRect(0, 0, area.w, area.h);
    context.putImageData(image, -area.x, -area.y);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, crop?.x, crop?.y, crop?.w, crop?.h, ...deps]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ imageRendering: "pixelated" }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
