"use client";

import { useCallback, useEffect, useRef } from "react";
import { SCALED_H, SCALED_W, rasterizeScaledRgba, type ScaledExtras } from "@/lib/c62/scaledDraw";

/** The RT-950 Pro's screen as it came so far */
export type ScreenCopy = {
  list: Uint8Array | null;
  /** All of one frame; else pieces of it are missing, or changed since */
  whole: boolean;
  crc: number;
  at: number;
  wholeAt: number;
  listeners: Set<() => void>;
};
export const emptyScreenCopy = (): ScreenCopy => ({ list: null, whole: false, crc: -1, at: 0, wholeAt: 0, listeners: new Set() });

/** A screen that never stands still is shown with pieces of two frames in it, after this long */
const MIXED_MS = 1500;

/** 240 x 320 pixels, drawn from the radio's own drawing calls */
export default function Rt950Screen({ copy, off, extras }: { copy: ScreenCopy; off: boolean; extras: ScaledExtras }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { rssi, squelch } = extras;
  const draw = useCallback(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    if (off) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, SCALED_W, SCALED_H);
      return;
    }
    if (!copy.list || (!copy.whole && Date.now() - copy.wholeAt < MIXED_MS)) return;
    const rgba = rasterizeScaledRgba(copy.list, { rssi, squelch });
    if (rgba) ctx.putImageData(new ImageData(rgba, SCALED_W, SCALED_H), 0, 0);
  }, [copy, off, rssi, squelch]);
  useEffect(() => {
    draw();
    copy.listeners.add(draw);
    return () => {
      copy.listeners.delete(draw);
    };
  }, [copy, draw]);
  return (
    <canvas
      ref={ref}
      width={SCALED_W}
      height={SCALED_H}
      aria-label="the radio's screen"
      className="mx-auto block aspect-[240/320] w-full max-w-[360px] rounded-sm bg-black [image-rendering:pixelated]"
    />
  );
}
