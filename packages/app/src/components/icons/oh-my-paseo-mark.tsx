import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Svg, { Path } from "react-native-svg";
import type { Theme } from "@/styles/theme";
import mark from "../../../assets/images/oh-my-paseo/mark.json";

const Eclipse = withUnistyles(function Eclipse({ size, fill }: { size: number; fill: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={mark.path} fill={fill} fillRule="evenodd" />
    </Svg>
  );
});
const ink = (theme: Theme) => ({ fill: theme.colors.foreground });

// A single eclipse. Keep the cutout transparent for every surface and display scale.
export function OhMyPaseoMark({ size = 20 }: { size?: number }) {
  return <Eclipse size={size} uniProps={ink} />;
}

export function OhMyPaseoWordmark() {
  return (
    <View style={styles.wordmark}>
      <OhMyPaseoMark size={17} />
      <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        Oh My Paseo
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wordmark: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
    flexShrink: 1,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    letterSpacing: -0.15,
    fontWeight: theme.fontWeight.semibold,
    flexShrink: 1,
  },
}));
