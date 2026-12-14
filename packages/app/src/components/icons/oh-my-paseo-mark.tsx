import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export function OhMyPaseoMark({ size = 20 }: { size?: number }) {
  return (
    <Image
      accessible={false}
      source={require("../../../assets/images/oh-my-paseo/favicon.png")}
      style={styles.icon(size)}
    />
  );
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
  icon: (size: number) => ({ width: size, height: size }),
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
