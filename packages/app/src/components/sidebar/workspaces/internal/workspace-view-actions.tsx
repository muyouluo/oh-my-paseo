import { useCallback, useMemo } from "react";
import Activity from "lucide-react-native/icons/activity";
import Folder from "lucide-react-native/icons/folder";
import List from "lucide-react-native/icons/list";
import { useTranslation } from "react-i18next";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { useSidebarViewStore, type SidebarGroupMode } from "@/stores/sidebar-view-store";
import { usePanelStore } from "@/stores/panel-store";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  SIDEBAR_DISPLAY_MENU_TRIGGER_SIZE,
  SidebarDisplayPreferencesMenu,
} from "@/components/sidebar/display-preferences/menu";
import { sectionActionSlot } from "@/components/sidebar/sidebar-metrics";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";

function DisplayMenuAction() {
  const { t } = useTranslation();
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <View style={styles.railSlot}>
          <SidebarDisplayPreferencesMenu />
        </View>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8}>
        <Text style={styles.tooltipText}>{t("sidebar.display.trigger")}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const modes = ["project", "status", "none"] as const;
const modeIcons = { project: Folder, status: Activity, none: List };

// Use the existing sidebar projection: switching between projects, status groups and a
// flat list preserves host, project and label filters, pinned rows and the normal sort.
function WorkspaceViewActions() {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  // At equal widths the longest Chinese label needs room for three glyphs and both insets.
  const narrow = usePanelStore((state) => state.sidebarWidth < 272);
  const grouping = useSidebarViewStore((state) => state.groupMode);
  const setGrouping = useSidebarViewStore((state) => state.setGroupMode);
  const collapsed = useSidebarCollapsedSectionsStore((state) => state.collapsedWorkspaces);
  const expand = useSidebarCollapsedSectionsStore((state) => state.toggleWorkspacesCollapsed);
  const changeMode = useCallback(
    (mode: SidebarGroupMode) => {
      setGrouping(mode);
      if (collapsed) expand();
    },
    [collapsed, expand, setGrouping],
  );
  const labels = useMemo(() => modes.map((mode) => t(`sidebar.display.grouping.${mode}`)), [t]);
  const iconsOnly = (!compact && narrow) || labels.some((label) => label.length > 3);
  const options = useMemo<SegmentedControlOption<SidebarGroupMode>[]>(
    () =>
      modes.map((mode, index) => {
        const Icon = modeIcons[mode];
        const label = labels[index]!;
        return {
          value: mode,
          label,
          testID: "sidebar-view-" + mode,
          tooltip: iconsOnly && !compact ? label : undefined,
          icon: iconsOnly ? (props) => <Icon {...props} /> : undefined,
        };
      }),
    [compact, labels, iconsOnly],
  );
  return (
    <>
      <SegmentedControl
        testID="sidebar-views"
        size="sm"
        options={options}
        value={collapsed ? null : grouping}
        onValueChange={changeMode}
        hideLabels={iconsOnly}
        variant={compact ? "pills" : "track"}
        touchLine={compact}
        fill
        style={compact ? styles.phoneModes : styles.modes}
      />
      {compact ? null : <DisplayMenuAction />}
    </>
  );
}

export const workspaceViewActions = <WorkspaceViewActions />;

const styles = StyleSheet.create((theme) => ({
  phoneModes: { flex: 1, minWidth: 0 },
  modes: { flex: 1, minWidth: 0, marginRight: theme.spacing[1] },
  railSlot: sectionActionSlot(SIDEBAR_DISPLAY_MENU_TRIGGER_SIZE),
  tooltipText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.popoverForeground,
  },
}));
