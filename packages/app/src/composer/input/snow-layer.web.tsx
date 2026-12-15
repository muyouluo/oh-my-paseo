import { useMemo } from "react";
import { View } from "react-native";
import { type IndicatorLoop, useIndicatorLoop } from "@/components/indicator-motion/loop.web";
import { SNOW_HEIGHT, SWAY, type SnowLayerProps } from "./snow";

const layerStyle = { position: "absolute", width: "100%" } as const;

export function SnowLayer({ children, durationMs, drift }: SnowLayerProps) {
  const loop = useMemo<IndicatorLoop>(
    () => ({
      durationMs,
      phase: "shared",
      keyframes: SWAY.map((x, i) => ({
        transform: `translate3d(${x * drift}px, ${SNOW_HEIGHT * (i / (SWAY.length - 1) - 1)}px, 0)`,
      })),
    }),
    [durationMs, drift],
  );
  const ref = useIndicatorLoop(loop);
  return (
    <View ref={ref} style={layerStyle}>
      {children}
    </View>
  );
}
