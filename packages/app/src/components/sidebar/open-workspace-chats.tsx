import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { bySizing } from "@/components/ui/control-geometry";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import {
  SIDEBAR_CONTENT_END_INSET,
  KEBAB_BOX,
  KEBAB_HIT_SLOP,
  TRAILING_GLYPH_INSET,
} from "./sidebar-metrics";
import { newSidebarChat } from "./new-chat";

export function WorkspaceChatControls({
  workspace,
  showAdd,
}: {
  workspace: SidebarWorkspaceEntry;
  showAdd: boolean;
}) {
  const { t } = useTranslation();
  const onAdd = useCallback(
    () => newSidebarChat(workspace.serverId, workspace.workspaceId),
    [workspace.serverId, workspace.workspaceId],
  );
  return (
    <View pointerEvents="box-none" style={styles.controls}>
      {showAdd ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("workbenchIcons.new") + " · " + workspace.name}
          testID={`sidebar-new-chat-${workspace.workspaceKey}`}
          onPress={onAdd}
          style={styles.addChat}
          highlightStyle={styles.hover}
        >
          <DensityIcon icon={Plus} color="foregroundMuted" size="sm" />
        </PressHighlight>
      ) : null}
    </View>
  );
}

const addWidth = { pointer: 26, touch: 44 };
// The menu is centred on the glyph rail. Keep its entire hit area clear of the add button.
const menuInset = (size: number) =>
  Math.max(SIDEBAR_CONTENT_END_INSET, size / 2 + KEBAB_HIT_SLOP.right - TRAILING_GLYPH_INSET);
export const chatRowStyles = StyleSheet.create({
  inset: {
    paddingRight: bySizing({
      pointer: menuInset(KEBAB_BOX.pointer) + addWidth.pointer,
      touch: menuInset(KEBAB_BOX.touch) + addWidth.touch,
    }),
  },
});

const styles = StyleSheet.create((theme) => ({
  hover: { backgroundColor: theme.colors.surfaceSidebarHover },
  controls: {
    position: "absolute",
    top: 0,
    bottom: theme.spacing[0.5],
    right: 0,
    flexDirection: "row",
    alignItems: "stretch",
  },
  addChat: {
    width: bySizing(addWidth),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
  },
}));
