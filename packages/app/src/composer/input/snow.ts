import type { ReactNode } from "react";

export const SNOW_HEIGHT = 96;

// Sample a gentle crosswind once. The native driver and the browser interpolate between samples.
export const SWAY = Array.from({ length: 17 }, (_, i) => Math.sin((i * Math.PI) / 8));

export interface SnowLayerProps {
  durationMs: number;
  drift: number;
  children: ReactNode;
}
