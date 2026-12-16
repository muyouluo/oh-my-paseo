import { memo, useId, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAppSettings } from "@/hooks/use-settings";
import type { ComposerFrost } from "@/appearance/composer-theme";
import { SNOW_HEIGHT } from "./snow";
import { SnowLayer } from "./snow-layer";

const FROST_RADIUS = 22;
const RIM = 5;

// A repeatable texture keeps the ice in place across focus changes and draft edits.
function texture(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function snowBank() {
  const sample = texture(724);
  let path = "M0 16 Q12 3 29 3";
  for (let x = 38; x < 771; x += 7) {
    const y = 4 + 1.55 * Math.sin(x / 24) + 0.68 * Math.cos(x / 8) + sample() * 1.6;
    path += ` L${x} ${y.toFixed(1)}`;
  }
  return path + " Q790 4 800 16 Q793 14 779 14 H21 Q7 14 0 16 Z";
}

const bank = snowBank();

// Draw small crystals as a handful of combined paths instead of hundreds of native views.
function crystalPaths() {
  const sample = texture(338);
  let needles = "";
  let dust = "";
  for (let i = 0; i < 48; i++) {
    const x = 186 - sample() ** 2 * 150;
    const length = (3 + 26 * sample()) * (x / 190);
    const tilt = (sample() - 0.64) * 0.9;
    for (let j = 0; j < length; j += 3) {
      const dx = x + tilt * j;
      const dy = j + (x > 165 ? 8 : 0);
      needles += `M${dx.toFixed(1)} ${dy}l${(tilt * 3).toFixed(1)} 3m0 0l${sample() > 0.5 ? 2 : -2} -2`;
    }
  }
  for (let i = 0; i < 530; i++) {
    const x = 190 - sample() ** 2 * 164;
    const y = (1 - Math.sqrt(sample())) * 87 * (x / 190);
    dust += `M${x.toFixed(1)} ${y.toFixed(1)}h0.15`;
  }
  return { needles, dust };
}

const crystals = crystalPaths();

function CrystalCorner({ palette, small }: { palette: ComposerFrost; small?: boolean }) {
  const id = useId();
  return (
    <View style={small ? styles.bottomLeft : styles.topRight}>
      <Svg width="100%" height="100%" viewBox="0 0 190 90" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={id} cx="100%" cy="0%" rx="100%" ry="115%">
            <Stop offset="0" stopColor={palette.ice} stopOpacity={0.25} />
            <Stop offset="1" stopColor={palette.ice} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={190} height={90} fill={`url(#${id})`} />
        <Path
          d={crystals.needles}
          stroke={palette.snow}
          strokeWidth={0.65}
          opacity={0.21}
          fill="none"
        />
        <Path
          d={crystals.dust}
          stroke={palette.snow}
          strokeWidth={1.25}
          strokeLinecap="round"
          opacity={0.16}
        />
      </Svg>
    </View>
  );
}

// Stack two identical tiles. Translating by one tile height makes the loop seamless.
const layers = [5900, 4770, 3940, 3480, 3030].map((durationMs, layer) => {
  const sample = texture(34211 + layer * 81371);
  const dots = Array.from({ length: 9 }, (_, i) => ({
    cx: `${((i + sample()) * 100) / 9}%` as const,
    cy: 2 + sample() * (SNOW_HEIGHT - 4),
    r: 0.8 + 0.7 * sample() + layer * 0.14,
    opacity: 0.25 + sample() * 0.35,
  }));
  return {
    durationMs,
    drift: [5, -4, 7, -6, 4][layer],
    flakes: dots.flatMap((dot, index) => [
      { ...dot, wideOnly: index % 2 === 1 },
      { ...dot, cy: dot.cy + SNOW_HEIGHT, wideOnly: index % 2 === 1 },
    ]),
  };
});

const Snowfall = memo(function Snowfall({ palette }: { palette: ComposerFrost }) {
  const compact = useIsCompactFormFactor();
  return (
    <View style={styles.sky} testID="composer-snowfall">
      {layers.slice(0, palette.layers ?? layers.length).map(({ durationMs, drift, flakes }) => (
        <SnowLayer
          key={durationMs}
          durationMs={Math.round(durationMs / (palette.speed ?? 1))}
          drift={drift}
        >
          <Svg width="100%" height={SNOW_HEIGHT * 2}>
            {flakes.map(({ cx, cy, r, opacity, wideOnly }) =>
              compact && wideOnly ? null : (
                <Circle
                  key={`${cx}-${cy}`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  opacity={opacity}
                  fill={palette.snow}
                />
              ),
            )}
          </Svg>
        </SnowLayer>
      ))}
    </View>
  );
});

function Snow({ palette }: { palette: ComposerFrost }) {
  const { settings } = useAppSettings();
  const motion = useIndicatorMotion({ animateWhenReduced: settings.composerSnowWhenReduced });
  const id = useId();
  return (
    <>
      {motion === "moving" ? <Snowfall palette={palette} /> : null}
      <View style={styles.bank} testID="composer-snow-bank">
        <Svg width="100%" height="100%" viewBox="0 0 800 16" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0" stopColor={palette.ice} stopOpacity={0.46} />
              <Stop offset="1" stopColor={palette.ice} stopOpacity={0.92} />
            </LinearGradient>
          </Defs>
          <Path d={bank} fill={`url(#${id})`} stroke={palette.ice} strokeWidth={0.6} />
        </Svg>
      </View>
    </>
  );
}

export function useFrostedFrame({
  palette,
  focused,
  snowEnabled = true,
  fullscreen,
  readOnly,
  overlay,
}: {
  palette?: ComposerFrost;
  focused: boolean;
  snowEnabled?: boolean;
  fullscreen: boolean;
  readOnly: boolean;
  overlay: boolean;
}) {
  const frame = fullscreen || readOnly || overlay ? undefined : palette;
  const surfaceStyle = useMemo(
    () =>
      frame && {
        backgroundColor: frame.surface,
        borderRadius: FROST_RADIUS,
        borderColor: focused ? frame.edge : frame.crease,
      },
    [frame, focused],
  );
  return {
    surfaceStyle,
    decoration: frame ? (
      <FrostedFrame palette={frame} focused={focused} snowEnabled={snowEnabled} />
    ) : null,
    backdrop: frame && snowEnabled ? <FrostedGlass palette={frame} /> : null,
  };
}

const FrostedGlass = memo(function FrostedGlass({ palette }: { palette: ComposerFrost }) {
  return (
    <View style={styles.glass} pointerEvents="none" aria-hidden>
      <CrystalCorner palette={palette} />
      <CrystalCorner palette={palette} small />
    </View>
  );
});

const FrostedFrame = memo(function FrostedFrame({
  palette,
  focused,
  snowEnabled,
}: {
  palette: ComposerFrost;
  focused: boolean;
  snowEnabled: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={StyleSheet.absoluteFill}
      testID="composer-frost-frame"
    >
      <View style={[styles.crease, { borderColor: palette.crease }]} />
      <View style={[styles.rim, { borderColor: palette.rim, opacity: focused ? 1 : 0.68 }]} />
      {snowEnabled ? <Snow palette={palette} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  crease: {
    position: "absolute",
    top: -RIM - 1,
    bottom: -RIM - 1,
    left: -RIM - 1,
    right: -RIM - 1,
    borderWidth: 1,
    borderRadius: FROST_RADIUS + RIM + 1,
  },
  rim: {
    position: "absolute",
    top: -RIM,
    bottom: -RIM,
    left: -RIM,
    right: -RIM,
    borderWidth: RIM,
    borderRadius: FROST_RADIUS + RIM,
  },
  glass: { ...StyleSheet.absoluteFill, borderRadius: FROST_RADIUS, overflow: "hidden" },
  topRight: { position: "absolute", top: 0, right: 0, width: 190, height: 90 },
  bottomLeft: {
    position: "absolute",
    bottom: 0,
    left: 0,
    width: 94,
    height: 51,
    transform: [{ rotate: "180deg" }],
  },
  bank: { position: "absolute", top: -RIM - 14, left: 10, right: 10, height: 16 },
  sky: {
    position: "absolute",
    bottom: "100%",
    marginBottom: RIM + 9,
    left: 0,
    right: 0,
    height: SNOW_HEIGHT,
    overflow: "hidden",
  },
});
