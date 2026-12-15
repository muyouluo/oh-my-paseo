import { useMemo } from "react";
import { Animated } from "react-native";
import { sharedIndicatorClock, useRunningClock } from "@/components/indicator-motion/clock";
import { SNOW_HEIGHT, SWAY, type SnowLayerProps } from "./snow";

export function SnowLayer({ children, durationMs, drift }: SnowLayerProps) {
  useRunningClock(sharedIndicatorClock, true);
  const style = useMemo(() => {
    const cycle = sharedIndicatorClock.cycle(durationMs);
    return {
      position: "absolute" as const,
      width: "100%" as const,
      transform: [
        {
          translateX: cycle.interpolate({
            inputRange: SWAY.map((_, i) => (durationMs * i) / (SWAY.length - 1)),
            outputRange: SWAY.map((x) => x * drift),
          }),
        },
        {
          translateY: cycle.interpolate({
            inputRange: [0, durationMs],
            outputRange: [-SNOW_HEIGHT, 0],
          }),
        },
      ],
    };
  }, [durationMs, drift]);
  return <Animated.View style={style}>{children}</Animated.View>;
}
