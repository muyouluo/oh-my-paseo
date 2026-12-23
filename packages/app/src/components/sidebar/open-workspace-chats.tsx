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
  SIDEBAR_CHEVRON_CENTER,
  SIDEBAR_PROJECT_ACTION_SIZE,
  SIDEBAR_PROJECT_ADD_CENTER,
  rowGeometry,
  WORKSPACE_ACTION_WIDTH,
  KEBAB_BOX,
  KEBAB_HIT_SLOP,
} from "@/oh-my-paseo/sidebar/metrics";
import { TRAILING_GLYPH_INSET } from "./sidebar-metrics";
import { newSidebarChat } from "./new-chat";

export function WorkspaceChatControls({
  workspace,
  showAdd,
  alignToTitle,
}: {
  workspace: SidebarWorkspaceEntry;
  showAdd: boolean;
  alignToTitle: boolean;
}) {
  const { t } = useTranslation();
  const onAdd = useCallback(
    () => newSidebarChat(workspace.serverId, workspace.workspaceId),
    [workspace.serverId, workspace.workspaceId],
  );
  return (
    <View
      pointerEvents="box-none"
      style={[styles.controls, alignToTitle ? styles.titleControls : styles.touchControls]}
    >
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

// On touch, keep the menu's extended hit area clear of the add button.
const touchMenuInset = Math.max(KEBAB_BOX.touch / 2 + KEBAB_HIT_SLOP.right - TRAILING_GLYPH_INSET);
export const chatRowStyles = StyleSheet.create({
  inset: {
    paddingRight: bySizing({
      pointer: SIDEBAR_PROJECT_ADD_CENTER - WORKSPACE_ACTION_WIDTH / 2,
      touch: touchMenuInset + SIDEBAR_PROJECT_ACTION_SIZE.touch,
    }),
  },
});

const styles = StyleSheet.create((theme) => {
  const { titleLine, rowPadding } = rowGeometry(theme.fontSize.base);
  return {
    hover: { backgroundColor: theme.colors.surfaceSidebarHover },
    controls: {
      position: "absolute",
      top: 0,
      flexDirection: "row",
      alignItems: "stretch",
    },
    titleControls: {
      right: SIDEBAR_CHEVRON_CENTER - SIDEBAR_PROJECT_ACTION_SIZE.pointer / 2,
      height: rowPadding * 2 + titleLine,
    },
    touchControls: { right: 0, bottom: theme.spacing[0.5] },
    addChat: {
      width: bySizing(SIDEBAR_PROJECT_ACTION_SIZE),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: theme.borderRadius.lg,
    },
  };
});
