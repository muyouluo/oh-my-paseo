import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ProjectDescriptor } from "@/stores/session-store";
import { symbols } from "./catalog";
import atlas from "./atlas.png";
import Flower from "lucide-react-native/icons/flower";
import Star from "lucide-react-native/icons/star";
import Sprout from "lucide-react-native/icons/sprout";
import Leaf from "lucide-react-native/icons/leaf";
import Trees from "lucide-react-native/icons/trees";
import Mountain from "lucide-react-native/icons/mountain";
import Feather from "lucide-react-native/icons/feather";
import Orbit from "lucide-react-native/icons/orbit";
import Rocket from "lucide-react-native/icons/rocket";
import Telescope from "lucide-react-native/icons/telescope";
import Moon from "lucide-react-native/icons/moon";
import Compass from "lucide-react-native/icons/compass";
import MapIcon from "lucide-react-native/icons/map";
import Flag from "lucide-react-native/icons/flag";
import Gem from "lucide-react-native/icons/gem";
import Waves from "lucide-react-native/icons/waves-horizontal";
import Anchor from "lucide-react-native/icons/anchor";
import Sailboat from "lucide-react-native/icons/sailboat";
import Ship from "lucide-react-native/icons/ship";
import Gamepad from "lucide-react-native/icons/gamepad";
import Code from "lucide-react-native/icons/code";
import Cpu from "lucide-react-native/icons/cpu";
import Terminal from "lucide-react-native/icons/terminal";
import Box from "lucide-react-native/icons/box";
import Hexagon from "lucide-react-native/icons/hexagon";
import Layers from "lucide-react-native/icons/layers";
import Triangle from "lucide-react-native/icons/triangle";
import GitBranch from "lucide-react-native/icons/git-branch";
import Folder from "lucide-react-native/icons/folder";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

const workspaceIcons = new Map([
  ["flower", withUnistyles(Flower)],
  ["star", withUnistyles(Star)],
  ["sprout", withUnistyles(Sprout)],
  ["leaf", withUnistyles(Leaf)],
  ["trees", withUnistyles(Trees)],
  ["mountain", withUnistyles(Mountain)],
  ["feather", withUnistyles(Feather)],
  ["orbit", withUnistyles(Orbit)],
  ["rocket", withUnistyles(Rocket)],
  ["telescope", withUnistyles(Telescope)],
  ["moon", withUnistyles(Moon)],
  ["compass", withUnistyles(Compass)],
  ["map", withUnistyles(MapIcon)],
  ["flag", withUnistyles(Flag)],
  ["gem", withUnistyles(Gem)],
  ["waves", withUnistyles(Waves)],
  ["anchor", withUnistyles(Anchor)],
  ["sailboat", withUnistyles(Sailboat)],
  ["ship", withUnistyles(Ship)],
  ["gamepad", withUnistyles(Gamepad)],
  ["code", withUnistyles(Code)],
  ["cpu", withUnistyles(Cpu)],
  ["terminal", withUnistyles(Terminal)],
  ["box", withUnistyles(Box)],
  ["hexagon", withUnistyles(Hexagon)],
  ["layers", withUnistyles(Layers)],
  ["triangle", withUnistyles(Triangle)],
  ["git-branch", withUnistyles(GitBranch)],
  ["folder", withUnistyles(Folder)],
  ["flask-conical", withUnistyles(FlaskConical)],
]);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
export function WorkspaceArt({ name }: { name: string }) {
  const Icon = workspaceIcons.get(name) ?? workspaceIcons.get("git-branch")!;
  return <Icon size={18} strokeWidth={1.7} uniProps={muted} />;
}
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
