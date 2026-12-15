import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ProjectDescriptor } from "@/stores/session-store";
import { symbols } from "./catalog";
import atlas from "./atlas.png";
export function SymbolArt({ name, size = 16 }: { name: string; size?: number }) {
  const index = Math.max(0, symbols.indexOf(name));
  return (
    <View style={styles.crop(size)} testID={"symbol-" + name} pointerEvents="none">
      <Image
        source={atlas}
        resizeMode="stretch"
        fadeDuration={0}
        style={styles.sprite(index, size)}
      />
    </View>
  );
}
export type Appearance = NonNullable<ProjectDescriptor["projectAppearance"]>;
export type Logo = NonNullable<Appearance["logo"]>;
export const logoPrefix = "omp-logo:";
export function logoUri(logo: Logo) {
  return logoPrefix + JSON.stringify(logo);
}
export function LogoArt({ logo, size }: { logo: Logo; size: number }) {
  if (logo.kind === "symbol") return <SymbolArt name={logo.value} size={size} />;
  const emoji = logo.kind === "emoji";
  return (
    <View style={styles.logo(size, emoji ? "transparent" : logo.color)}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={styles.text(size, emoji, logo.value.length > 1)}
      >
        {logo.value}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create(() => ({
  crop: (size: number) => ({ width: size, height: size, flexShrink: 0, overflow: "hidden" }),
  sprite: (i: number, size: number) => ({
    position: "absolute",
    width: size * 10,
    height: size * 14,
    left: -(i % 10) * size,
    top: -Math.floor(i / 10) * size,
  }),
  logo: (size: number, color: string) => ({
    width: size,
    height: size,
    backgroundColor: color,
    borderRadius: size / 4,
    alignItems: "center",
    justifyContent: "center",
  }),
  text: (size: number, emoji: boolean, multi: boolean) => ({
    fontWeight: "700",
    color: "#ffffff",
    fontSize: Math.round(size * (emoji ? 0.79 : 0.6 - Number(multi) * 0.17)),
    lineHeight: size,
    textAlign: "center",
    includeFontPadding: false,
  }),
}));
