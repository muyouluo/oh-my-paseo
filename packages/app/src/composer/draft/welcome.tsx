import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Folder from "lucide-react-native/icons/folder";
import GitBranch from "lucide-react-native/icons/git-branch";
import { AppearanceText as Text } from "@/appearance/text";
import { isNative } from "@/constants/platform";
import { KeyboardReservation } from "@/keyboard/shift";
import { useStreamTopOverlayInset } from "@/agent-stream/top-overlay";
import { DensityIcon } from "@/components/ui/density-icon";
import { useWorkspaceFields } from "@/stores/session-store-hooks";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { usePaneContext } from "@/panels/pane-context";
import { ComposerImportPill } from "./import-pill";
import { SessionPrompts } from "./prompt-suggestions";
import type { DraftConversation } from "./timeline";
import { resolveDraftWorkingDirectory } from "./workspace-tab-core";

export function DraftWelcome({ serverId, draft }: { serverId: string; draft: DraftConversation }) {
  const { t } = useTranslation();
  const { openImportSheet } = usePaneContext();
  const draftKey = buildDraftStoreKey({ serverId, agentId: draft.tabId, draftId: draft.draftId });
  const topInset = useStreamTopOverlayInset();
  const clearance = useMemo(() => ({ height: topInset }), [topInset]);
  const [height, setHeight] = useState(0);
  const measure = useCallback((event: LayoutChangeEvent) => {
    setHeight(Math.round(event.nativeEvent.layout.height));
  }, []);
  const workspace = useWorkspaceFields(serverId, draft.workspaceId, (w) => ({
    directory: w.workspaceDirectory,
    branch: w.gitRuntime?.currentBranch,
  }));
  const cwd = resolveDraftWorkingDirectory({
    workspaceDirectory: workspace?.directory ?? null,
    initialSetup: draft.setup ?? null,
  });
  const branch = cwd === workspace?.directory ? workspace?.branch : null;
  // Let taps outside the composer continue to dismiss the keyboard, even on small screens.
  return (
    <>
      {isNative ? <KeyboardReservation /> : null}
      {topInset > 0 ? <View style={clearance} pointerEvents="none" /> : null}
      <View onLayout={measure} style={styles.frame} pointerEvents="box-none" testID="draft-intro">
        {height >= 138 ? (
          <View style={styles.intro} pointerEvents="box-none">
            <View style={styles.heading}>
              <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
                {t("workbench.newChat")}
              </Text>
            </View>
            {height >= 380 ? <Text style={styles.help}>{t("workbench.sharedFiles")}</Text> : null}
            {cwd ? (
              <View style={styles.context}>
                <DensityIcon icon={Folder} color="foregroundMuted" size="sm" />
                <Text style={styles.path} numberOfLines={1} ellipsizeMode="middle">
                  {cwd}
                </Text>
                {branch ? (
                  <View style={styles.branch}>
                    <DensityIcon icon={GitBranch} color="foregroundMuted" size="sm" />
                    <Text style={styles.path} numberOfLines={1}>
                      {branch}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {height >= 265 ? <SessionPrompts draftKey={draftKey} /> : null}
            {height >= 316 || (height >= 164 && height < 265) ? (
              <ComposerImportPill onPress={openImportSheet} />
            ) : null}
          </View>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.spacing[4],
    overflow: "hidden",
  },
  intro: { alignItems: "center", gap: theme.spacing[3], width: "100%", maxWidth: 488 },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.semibold,
    fontSize: theme.fontSize["2xl"],
  },
  help: {
    color: theme.colors.foregroundMuted,
    textAlign: "center",
    fontSize: theme.fontSize.base,
    lineHeight: Math.round(theme.fontSize.base * 1.5),
  },
  context: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    marginTop: theme.spacing[1],
  },
  branch: {
    maxWidth: "40%",
    flexDirection: "row",
    flexShrink: 1,
    gap: theme.spacing[1],
    alignItems: "center",
    marginLeft: theme.spacing[1],
    backgroundColor: theme.colors.surfaceHover,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  path: { flexShrink: 1, fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
