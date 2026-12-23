import {
  SidebarWorkspaceShortcutBadge,
  WorkspaceSelectionCheckbox,
  WorkspaceTitleTrailing,
  type SidebarWorkspaceTrailingPresentation,
} from "@/components/sidebar/sidebar-workspace-row-content";
export {
  SidebarWorkspaceTrailingActionBase,
  type SidebarWorkspaceTrailingPresentation,
} from "@/components/sidebar/sidebar-workspace-row-content";
export { chatRowStyles } from "@/components/sidebar/open-workspace-chats";
import { memo, useMemo, useCallback, useState, type ReactNode } from "react";
import { Text, View, type PointerEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { STATUS_BUCKET_ORDER } from "@/utils/sidebar-agent-state";
import { getStatusBucketLabel } from "@/hooks/sidebar-status-view-model";
import type { ConversationSummary } from "@/utils/workspace-agent-activity";
import { DensityIcon } from "@/components/ui/density-icon";
import Check from "lucide-react-native/icons/check";
import { densityIconBox } from "@/styles/density";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleX from "lucide-react-native/icons/circle-x";
import Clock3 from "lucide-react-native/icons/clock-3";
import Radio from "lucide-react-native/icons/radio";
import { WorkspaceGlyph } from "@/workbench-icons/identity";
import { archivedMarkStyles, archivedRowRecedes } from "@/components/archived-mark";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ProjectStatusIndicator, CornerStatus } from "@/components/sidebar/project-leading-visual";
import { WORKSPACE_ACTION_WIDTH, rowGeometry } from "./metrics";
import type { SidebarSurfaceBackdrop } from "@/styles/surface-backdrop";
import {
  WorkspaceMetaRow,
  type WorkspaceServiceSummary,
} from "@/components/sidebar/workspace-meta-row";
import { WorkspaceHoverCard } from "@/components/workspace-hover-card";
import { isHoverPointer } from "@/components/ui/menu/menu-pointer";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import type { HostBadgeModel } from "@/hosts/appearance";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import {
  hasSidebarWorkspaceTrailing,
  type SidebarWorkspaceTrailing,
} from "@/components/sidebar/workspace-trailing";
import { useAppSettings } from "@/hooks/use-settings";
import type { Theme } from "@/styles/theme";
import { WorkspaceChatControls } from "@/components/sidebar/open-workspace-chats";
import { resolveSidebarWorkspacePrimaryLabel } from "@/components/sidebar/sidebar-workspace-title";
import { SidebarWorkspaceArchiveButton } from "@/components/sidebar/sidebar-workspace-menu";
import { useWorkspaceLabelDefinitions } from "@/workspace-labels";

const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

function useWorkspaceRowHover(isDragging?: boolean, isEditingTitle?: boolean) {
  const [isHovered, setIsHovered] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const handlePointerEnter = useCallback(
    (event: PointerEvent) => {
      if (!isHoverPointer(event)) return;
      if (!contextMenuOpen) setIsHovered(true);
    },
    [contextMenuOpen],
  );
  const handlePointerLeave = useCallback((event: PointerEvent) => {
    if (!isHoverPointer(event)) return;
    setIsHovered(false);
  }, []);
  const handleContextMenuOpenChange = useCallback((open: boolean) => {
    setContextMenuOpen(open);
    if (open) setIsHovered(false);
  }, []);
  return {
    isHovered: isHovered && !contextMenuOpen && !isDragging && !isEditingTitle,
    contextMenuOpen,
    handleContextMenuOpenChange,
    handlePointerEnter,
    handlePointerLeave,
  };
}

export function SidebarWorkspaceRowFrame({
  workspace,
  isCreating,
  isDragging = false,
  isEditingTitle,
  isSelectionMode,
  showArchiveIndicator,
  children,
}: {
  workspace: SidebarWorkspaceEntry;
  isCreating?: boolean;
  isDragging?: boolean;
  /** Keep hover actions and the hover card out of the title editor. */
  isEditingTitle?: boolean;
  /** Hover cards would cover neighbouring rows while the user clicks through a selection. */
  isSelectionMode?: boolean;
  showArchiveIndicator?: boolean;
  children: (input: {
    isHovered: boolean;
    contextMenuOpen: boolean;
    onContextMenuOpenChange: (open: boolean) => void;
    chatControls: boolean;
  }) => ReactNode;
}) {
  const revealsWithoutHover = useRevealsWithoutHover();
  const {
    isHovered,
    contextMenuOpen,
    handleContextMenuOpenChange,
    handlePointerEnter,
    handlePointerLeave,
  } = useWorkspaceRowHover(isDragging, isEditingTitle);
  const chatControls = !isCreating && !isSelectionMode && !isDragging && !showArchiveIndicator;
  const content = children({
    isHovered,
    contextMenuOpen,
    onContextMenuOpenChange: handleContextMenuOpenChange,
    chatControls,
  });
  return (
    <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
      {revealsWithoutHover ? (
        content
      ) : (
        <WorkspaceHoverCard
          workspace={workspace}
          prHint={workspace.prHint}
          isDragging={isDragging}
          disabled={contextMenuOpen || isEditingTitle || isSelectionMode || showArchiveIndicator}
        >
          {content}
        </WorkspaceHoverCard>
      )}
      {chatControls ? (
        <WorkspaceChatControls
          workspace={workspace}
          alignToTitle={!revealsWithoutHover}
          showAdd={!isEditingTitle && (revealsWithoutHover || isHovered)}
        />
      ) : null}
    </View>
  );
}

/** What a row draws about its workspace, which an archived one can supply as well. */
export type SidebarWorkspaceRowSubject = Pick<
  SidebarWorkspaceEntry,
  | "workspaceKey"
  | "serverId"
  | "workspaceId"
  | "projectViewKey"
  | "name"
  | "currentBranch"
  | "conversations"
  | "symbol"
  | "statusBucket"
  | "workspaceKind"
  | "labels"
  | "waitingOn"
  | "heartbeatCount"
  | "prHint"
>;

const signals = {
  needs_input: { icon: CircleAlert, color: "statusDotWarning" },
  failed: { icon: CircleX, color: "statusDotDanger" },
  running: { icon: Radio, color: "statusDotRunning" },
  waiting: { icon: Clock3, color: "foregroundMuted" },
  attention: { icon: Check, color: "statusDotSuccess" },
} as const;

function ConversationCounts({
  summary,
  editing,
  loading,
  archived,
}: {
  summary?: ConversationSummary;
  editing: boolean;
  loading: boolean;
  archived: boolean;
}) {
  const { t } = useTranslation();
  if (!summary || editing || loading || archived) return null;
  const buckets = STATUS_BUCKET_ORDER.filter((bucket) => bucket !== "done").filter(
    (bucket) => summary.counts[bucket] > 0,
  );
  if (!buckets.length || (buckets.length === 1 && summary.counts[buckets[0]] === 1)) return null;
  const label = buckets
    .map((bucket) => getStatusBucketLabel(bucket, t) + " " + summary.counts[bucket])
    .join(", ");
  return (
    <View testID="conversation-counts" accessible accessibilityLabel={label} style={styles.signals}>
      {buckets.map((bucket) => (
        <View key={bucket} style={styles.signal}>
          <DensityIcon {...signals[bucket]} size="xs" />
          <Text style={styles.signalValue}>{summary.counts[bucket]}</Text>
        </View>
      ))}
    </View>
  );
}

export function rowAccessibility(selectionMode: boolean, selected: boolean) {
  return selectionMode ? { checked: selected } : { selected };
}
function statusForRow(
  loading: boolean | undefined,
  bucket: SidebarWorkspaceEntry["statusBucket"] | undefined,
  workspace: SidebarWorkspaceRowSubject,
) {
  return loading ? "running" : (bucket ?? workspace.statusBucket);
}
function archivedProjectKey(workspace: SidebarWorkspaceRowSubject, archived: boolean) {
  return archived ? workspace.projectViewKey : null;
}

export const SidebarWorkspaceRowContent = memo(function SidebarWorkspaceRowContent({
  workspace,
  hostBadge,
  leadingProjectName = null,
  leadingProjectIconDataUri = null,
  serviceSummary = null,
  backdrop,
  isHovered,
  isLoading,
  isCreating = false,
  isArchived = false,
  showArchiveIndicator = false,
  isSelectionMode = false,
  isBulkSelected = false,
  shortcutNumber = null,
  showShortcutBadge,
  rowBucket,
  titleEditor,
  children,
}: {
  workspace: SidebarWorkspaceRowSubject;
  hostBadge?: HostBadgeModel | null;
  /** The project is named on the second line when no project header contains this row. */
  leadingProjectName?: string | null;
  leadingProjectIconDataUri?: string | null;
  serviceSummary?: WorkspaceServiceSummary | null;
  /** The row's current background, so the project status badge can knock out of it. */
  backdrop: SidebarSurfaceBackdrop;
  isHovered: boolean;
  isLoading: boolean;
  isCreating?: boolean;
  /** Marks the row of an archived workspace. Needs the project icon as its leading visual. */
  isArchived?: boolean;
  /** Dims the row's status, title, and metadata while keeping the trailing spinner crisp. */
  showArchiveIndicator?: boolean;
  isSelectionMode?: boolean;
  isBulkSelected?: boolean;
  shortcutNumber?: number | null;
  showShortcutBadge?: boolean;
  rowBucket?: SidebarWorkspaceEntry["statusBucket"];
  reserveIdleStatusIndicatorSpace?: boolean;
  /** Takes the title's place, in a box exactly one title line tall, while renaming in place. */
  titleEditor?: ReactNode;
  children?: ReactNode;
}) {
  const {
    settings: { workspaceTitleSource },
  } = useAppSettings();
  const workspaceLabel = resolveSidebarWorkspacePrimaryLabel({ workspace, workspaceTitleSource });
  // The workspace carries label names; their colors live in its host's catalog, so the row is
  // where the two meet — the meta line is handed finished definitions.
  const labels = useWorkspaceLabelDefinitions(workspace.serverId, workspace.labels);
  const { titleStyle, leadingStyle, metaStyle } = useRowTextStyles({
    isHovered,
    isBulkSelected,
    isCreating,
    isArchived,
    backdrop,
    isArchiving: showArchiveIndicator,
  });

  let leadingVisual: ReactNode;
  const archivedProject = archivedProjectKey(workspace, isArchived);
  if (isSelectionMode) {
    leadingVisual = (
      <WorkspaceSelectionCheckbox checked={isBulkSelected} workspaceKey={workspace.workspaceKey} />
    );
  } else if (leadingProjectName && archivedProject !== null) {
    leadingVisual = (
      <ProjectStatusIndicator
        iconDataUri={leadingProjectIconDataUri}
        displayName={leadingProjectName}
        projectViewKey={archivedProject}
        statusBucket={workspace.statusBucket}
        backdrop={backdrop}
        loading={isLoading}
        archived={isArchived}
        testID={`sidebar-row-project-icon-${workspace.workspaceKey}`}
      />
    );
  } else {
    leadingVisual = (
      <View
        style={styles.workspaceStatusDot}
        testID={`workspace-status-indicator-${statusForRow(isLoading, rowBucket, workspace)}`}
      >
        <WorkspaceGlyph
          serverId={workspace.serverId}
          workspaceId={workspace.workspaceId}
          symbol={workspace.symbol}
        />
        <CornerStatus bucket={statusForRow(isLoading, rowBucket, workspace)} backdrop={backdrop} />
      </View>
    );
  }

  return (
    <View style={styles.workspaceRowContent}>
      <View style={styles.workspaceRowMain}>
        <View style={leadingStyle}>{leadingVisual}</View>
        <View style={styles.workspaceContentColumn}>
          <View style={styles.workspaceTitleRow}>
            {titleEditor ? (
              <View style={styles.workspaceTitleEditorSlot}>{titleEditor}</View>
            ) : (
              <Text
                style={titleStyle}
                numberOfLines={1}
                testID={`sidebar-workspace-title-${workspace.workspaceKey}`}
              >
                {workspaceLabel}
              </Text>
            )}
            <ConversationCounts
              summary={workspace.conversations}
              editing={!!titleEditor}
              loading={isLoading}
              archived={isArchived}
            />
            <WorkspaceTitleTrailing
              workspaceKey={workspace.workspaceKey}
              waitingOn={workspace.waitingOn}
              heartbeatCount={workspace.heartbeatCount}
            >
              {children}
            </WorkspaceTitleTrailing>
          </View>
          <View style={metaStyle}>
            <WorkspaceMetaRow
              currentBranch={
                workspace.currentBranch === workspaceLabel ? null : workspace.currentBranch
              }
              projectName={leadingProjectName}
              projectIconDataUri={isArchived ? null : leadingProjectIconDataUri}
              hostBadge={hostBadge ?? null}
              prHint={workspace.prHint}
              serviceSummary={serviceSummary}
              labels={labels}
              workspace={workspace}
            />
          </View>
        </View>
      </View>
      {!isSelectionMode && showShortcutBadge && shortcutNumber !== null ? (
        <View style={styles.shortcutBadgeOverlay} pointerEvents="none">
          <SidebarWorkspaceShortcutBadge number={shortcutNumber} />
        </View>
      ) : null}
    </View>
  );
});

/** How the row's state weighs its title, leading visual and meta line. */
function useRowTextStyles({
  isHovered,
  isBulkSelected,
  isCreating,
  isArchived,
  backdrop,
  isArchiving,
}: {
  isHovered: boolean;
  isBulkSelected: boolean;
  isCreating: boolean;
  isArchived: boolean;
  backdrop: SidebarSurfaceBackdrop;
  isArchiving: boolean;
}) {
  const selected = backdrop === "surfaceSidebarSelected";
  const highlighted = isHovered || isBulkSelected || selected;
  const receded = isArchived && archivedRowRecedes(backdrop);
  return useMemo(
    () => ({
      titleStyle: [
        styles.workspaceBranchText,
        highlighted && styles.workspaceBranchTextHovered,
        selected && styles.workspaceBranchTextSelected,
        isCreating && styles.workspaceBranchTextCreating,
        receded && archivedMarkStyles.receded,
        isArchiving && styles.workspaceBranchTextArchiving,
      ],
      leadingStyle: [styles.leadingVisualWrapper, isArchiving && styles.archivingDimmed],
      metaStyle: [receded && archivedMarkStyles.receded, isArchiving && styles.archivingDimmed],
    }),
    [highlighted, selected, isCreating, receded, isArchiving],
  );
}

const sidebarWorkspaceRowStyles = StyleSheet.create((theme) => {
  const { titleLine } = rowGeometry(theme.fontSize.base);
  return {
    // Keep the title and badges outside the action's hit box even before hover.
    trailingActionSlot: {
      position: "relative",
      minWidth: WORKSPACE_ACTION_WIDTH,
      minHeight: titleLine,
      flexShrink: 0,
      alignItems: "flex-end",
    },
    trailingActionOverlay: {
      position: "absolute",
      top: 0,
      right: 0,
      height: titleLine,
      flexDirection: "row",
      alignItems: "center",
    },
  };
});

/** The archive action temporarily replaces the time or diff without moving the title. */
export function resolveTrailingActionVisibility({
  workspace,
  trailing,
  hasArchiveAction,
  isHovered,
  isTouchPlatform,
  showShortcut,
  isSelectionMode = false,
  showArchiveIndicator = false,
}: {
  workspace: SidebarWorkspaceEntry;
  trailing: SidebarWorkspaceTrailing;
  hasArchiveAction: boolean;
  isHovered: boolean;
  isTouchPlatform: boolean;
  showShortcut: boolean;
  isSelectionMode?: boolean;
  showArchiveIndicator?: boolean;
}): {
  trailingPresentation: SidebarWorkspaceTrailingPresentation;
  showKebab: boolean;
  showArchiveButton: boolean;
  showArchivingSpinner: boolean;
  renderSlot: boolean;
} {
  const hasTrailing = hasSidebarWorkspaceTrailing({ workspace, trailing });
  const allowRowActions = hasArchiveAction && !isSelectionMode;
  const hasContent = hasTrailing && !(allowRowActions && isTouchPlatform);
  const showActions = allowRowActions && !showShortcut && !showArchiveIndicator;
  const showArchiveButton = showActions && !isTouchPlatform && isHovered;
  let trailingPresentation: SidebarWorkspaceTrailingPresentation = "absent";
  if (hasContent) {
    trailingPresentation =
      showShortcut || showArchiveButton || showArchiveIndicator ? "hidden" : "visible";
  }
  return {
    trailingPresentation,
    showKebab: showActions && isTouchPlatform,
    showArchiveButton,
    showArchivingSpinner: showArchiveIndicator,
    renderSlot: allowRowActions || hasTrailing || showArchiveIndicator,
  };
}

export function SidebarWorkspaceTrailingActionSlot({ children }: { children: ReactNode }) {
  return <View style={sidebarWorkspaceRowStyles.trailingActionSlot}>{children}</View>;
}

export function SidebarWorkspaceTrailingActionOverlay({
  visible,
  workspaceKey,
  onArchiveButtonPress,
  showArchiveIndicator = false,
  indicatorLabel,
  children,
}: {
  visible: boolean;
  workspaceKey: string;
  onArchiveButtonPress?: () => void;
  /** Replaces hover actions with a neutral spinner in the same trailing slot. */
  showArchiveIndicator?: boolean;
  /** What the spinner stands for, when it is not archiving. */
  indicatorLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (showArchiveIndicator) {
    return (
      <View
        style={sidebarWorkspaceRowStyles.trailingActionOverlay}
        testID="workspace-archive-pending-indicator"
      >
        <View style={styles.archivingSpinnerSlot}>
          <ThemedLoadingSpinner
            size={14}
            uniProps={foregroundMutedColorMapping}
            accessibilityLabel={indicatorLabel ?? t("sidebar.workspace.actions.archiving")}
          />
        </View>
      </View>
    );
  }
  if (!visible || (!children && !onArchiveButtonPress)) return null;
  return (
    <View style={sidebarWorkspaceRowStyles.trailingActionOverlay}>
      {onArchiveButtonPress ? (
        <SidebarWorkspaceArchiveButton
          workspaceKey={workspaceKey}
          onArchive={onArchiveButtonPress}
        />
      ) : (
        children
      )}
    </View>
  );
}

// The status dot centres on the title's first line, so both share its line height.
const styles = StyleSheet.create((theme) => {
  const { titleLine } = rowGeometry(theme.fontSize.base);
  return {
    workspaceRowContent: {
      position: "relative",
    },
    workspaceRowMain: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: theme.spacing[2],
      width: "100%",
    },
    leadingVisualWrapper: {
      flexShrink: 0,
    },
    archivingDimmed: {
      opacity: 0.55,
    },
    archivingSpinnerSlot: {
      width: WORKSPACE_ACTION_WIDTH,
      height: titleLine,
      alignItems: "center",
      justifyContent: "center",
    },
    workspaceContentColumn: {
      flex: 1,
      minWidth: 0,
    },
    signals: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[1],
      height: titleLine,
      flexShrink: 0,
    },
    signal: { flexDirection: "row", alignItems: "center", gap: theme.spacing[0.5] },
    signalValue: {
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.sm,
      fontVariant: ["tabular-nums"],
    },
    workspaceTitleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: theme.spacing[2],
    },
    shortcutBadgeOverlay: {
      position: "absolute",
      top: 1,
      right: 0,
    },
    workspaceStatusDot: {
      position: "relative",
      width: densityIconBox("md"),
      height: titleLine,
      borderRadius: theme.borderRadius.full,
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
    },
    // The title owns the first line outright now that the host, change request and CI moved
    // to the meta row, so it takes the full width the trailing slot leaves behind.
    workspaceBranchText: {
      color: theme.colors.foreground,
      fontSize: theme.fontSize.base,
      fontWeight: theme.fontWeight.medium,
      lineHeight: titleLine,
      opacity: 0.86,
      flex: 1,
      minWidth: 0,
    },
    workspaceTitleEditorSlot: {
      height: titleLine,
      flex: 1,
      minWidth: 0,
    },
    workspaceBranchTextCreating: {
      opacity: 0.92,
    },
    workspaceBranchTextSelected: {
      color: theme.colors.accentBright,
      fontWeight: theme.fontWeight.medium,
    },
    workspaceBranchTextHovered: {
      opacity: 1,
    },
    workspaceBranchTextArchiving: {
      opacity: 0.45,
    },
  };
});
