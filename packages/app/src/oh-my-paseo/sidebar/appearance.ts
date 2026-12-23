import { StyleSheet } from "react-native-unistyles";
import { rowGeometry } from "./metrics";

export const PROJECT_ICON_SIZE = 24;

export const sidebarAppearance = StyleSheet.create((theme) => ({
  group: { paddingBottom: theme.spacing[2] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 19,
    fontWeight: theme.fontWeight.semibold,
  },
  label: { lineHeight: rowGeometry(theme.fontSize.base).titleLine },
  project: { width: PROJECT_ICON_SIZE, height: PROJECT_ICON_SIZE },
}));
