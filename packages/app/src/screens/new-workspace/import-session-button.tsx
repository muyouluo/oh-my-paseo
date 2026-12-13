import Import from "lucide-react-native/icons/import";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

/** In the phone header or aligned with the desktop page title. */
export function ImportSessionButton({
  compact,
  onPress,
}: {
  compact: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={compact ? styles.compact : styles.wide}>
      <Button
        variant="ghost"
        leftIcon={Import}
        numberOfLines={1}
        onPress={onPress}
        style={compact ? styles.compactButton : styles.pill}
        textStyle={compact ? styles.compactText : undefined}
        testID="new-workspace-import-session"
      >
        {t("importSession.title")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  compact: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
  },
  compactButton: {
    maxWidth: "100%",
  },
  compactText: {
    flexShrink: 1,
  },
  wide: {
    flexShrink: 1,
    maxWidth: "50%",
  },
  pill: {
    borderRadius: theme.borderRadius.lg,
  },
}));
