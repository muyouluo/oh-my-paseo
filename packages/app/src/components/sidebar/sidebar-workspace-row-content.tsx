import { useWorkspaceRowPress } from "../../../modules/paseo-press-feedback";
import { useWorkspaceSelectionPress } from "@/sidebar-selection";
import { memo, useMemo, useCallback, useState, type ReactNode } from "react";
import { Text, View, type PointerEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { STATUS_BUCKET_ORDER } from "@/utils/sidebar-agent-state";
import { getStatusBucketLabel } from "@/hooks/sidebar-status-view-model";
import type { ConversationSummary } from "@/utils/workspace-agent-activity";
import { DensityIcon } from "@/components/ui/density-icon";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleX from "lucide-react-native/icons/circle-x";
import Clock3 from "lucide-react-native/icons/clock-3";
import Radio from "lucide-react-native/icons/radio";
import Check from "lucide-react-native/icons/check";
import { WorkspaceGlyph } from "@/workbench-icons/identity";
import { archivedMarkStyles, archivedRowRecedes } from "@/components/archived-mark";
import { bySizing } from "@/components/ui/control-geometry";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ProjectStatusIndicator, CornerStatus } from "@/components/sidebar/project-leading-visual";
import {
  TRAILING_TEXT_END_MARGIN,
  TRAILING_TEXT_OVERHANG,
} from "@/components/sidebar/sidebar-metrics";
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
import { useSidebarRowItems } from "@/components/sidebar/display-preferences/model";
import { WorkspaceHeartbeatCount } from "@/components/sidebar/workspace-heartbeat-count";
import { WorkspaceWaitingCount } from "@/components/sidebar/workspace-waiting-count";
import { SIDEBAR_ROW_TITLE_LINE } from "@/components/sidebar/sidebar-metrics";
import { densityIconBox } from "@/styles/density";
import type { Theme } from "@/styles/theme";
import { WorkspaceChatControls } from "@/components/sidebar/open-workspace-chats";
import { resolveSidebarWorkspacePrimaryLabel } from "@/components/sidebar/sidebar-workspace-title";
import { SCRIM_WIDTH, TrailingActionScrim } from "@/components/ui/trailing-action-scrim";
import { SidebarWorkspaceArchiveButton } from "@/components/sidebar/sidebar-workspace-menu";
import { useWorkspaceLabelDefinitions } from "@/workspace-labels";

const checkedIconMapping = (theme: Theme) => ({
  color: theme.colors.accentForeground,
});
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

const ThemedCheck = withUnistyles(Check);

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
  selected,
  onPress,
  didLongPressRef,
  onDragPressIn,
  isCreating,
  isDragging = false,
  isEditingTitle,
  isSelectionMode,
  showArchiveIndicator,
  children,
}: {
  workspace: SidebarWorkspaceEntry;
  selected: boolean;
  onPress: () => void;
  didLongPressRef?: React.RefObject<boolean>;
  onDragPressIn?: Parameters<typeof useWorkspaceSelectionPress>[0]["onPressIn"];
  isCreating?: boolean;
  isDragging?: boolean;
  /** Keep hover actions and the hover card out of the title editor. */
  isEditingTitle?: boolean;
  /** Hover cards would cover neighbouring rows while the user clicks through a selection. */
  isSelectionMode?: boolean;
  showArchiveIndicator?: boolean;
  children: (input: {
    rowBucket: SidebarWorkspaceEntry["statusBucket"];
    isHovered: boolean;
    contextMenuOpen: boolean;
    onContextMenuOpenChange: (open: boolean) => void;
    chatControls: boolean;
    press: ReturnType<typeof useWorkspaceSelectionPress>;
    delayPressIn: number | undefined;
    feedback: ReactNode;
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
  const navigation = useWorkspaceRowPress({
    didLongPressRef,
    onPress,
    selected,
  });
  const press = useWorkspaceSelectionPress({
    workspaceKey: workspace.workspaceKey,
    onNavigate: navigation.onPress,
    onNavigatePressIn: navigation.onPressIn,
    onPressIn: onDragPressIn,
  });
  const content = children({
    rowBucket: workspace.statusBucket,
    isHovered,
    contextMenuOpen,
    onContextMenuOpenChange: handleContextMenuOpenChange,
    chatControls,
    press,
    delayPressIn: navigation.delayPressIn,
    feedback: navigation.feedback,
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
  if (isSelectionMode) {
    leadingVisual = (
      <WorkspaceSelectionCheckbox checked={isBulkSelected} workspaceKey={workspace.workspaceKey} />
    );
  } else if (leadingProjectName && isArchived) {
    leadingVisual = (
      <ProjectStatusIndicator
        iconDataUri={leadingProjectIconDataUri}
        displayName={leadingProjectName}
        projectViewKey={workspace.projectViewKey}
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
        <WorkspaceGlyph serverId={workspace.serverId} workspaceId={workspace.workspaceId} />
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

/**
 * The right end of the title line: the waiting count, the heartbeat count, then the slot for the
 * time or diff.
 */
function WorkspaceTitleTrailing({
  workspaceKey,
  waitingOn,
  heartbeatCount,
  children,
}: {
  workspaceKey: string;
  waitingOn: number;
  heartbeatCount: number;
  children?: ReactNode;
}) {
  const { waitingCount: showWaitingCount, heartbeats: showHeartbeats } = useSidebarRowItems();
  return (
    <View style={styles.workspaceTitleTrailing}>
      {showWaitingCount && waitingOn > 0 ? (
        <View style={styles.titleLineBadge}>
          <WorkspaceWaitingCount
            count={waitingOn}
            testID={`sidebar-workspace-waiting-count-${workspaceKey}`}
          />
        </View>
      ) : null}
      {showHeartbeats && heartbeatCount > 0 ? (
        <View style={styles.titleLineBadge}>
          <WorkspaceHeartbeatCount
            count={heartbeatCount}
            testID={`sidebar-workspace-heartbeat-count-${workspaceKey}`}
          />
        </View>
      ) : null}
      <View style={sidebarWorkspaceRowStyles.rowRight}>{children}</View>
    </View>
  );
}

function WorkspaceSelectionCheckbox({
  checked,
  workspaceKey,
}: {
  checked: boolean;
  workspaceKey: string;
}) {
  return (
    <View style={styles.workspaceStatusDot} testID={`sidebar-workspace-checkbox-${workspaceKey}`}>
      <View style={checked ? styles.selectionCheckboxChecked : styles.selectionCheckbox}>
        {checked ? <ThemedCheck size={11} strokeWidth={2.5} uniProps={checkedIconMapping} /> : null}
      </View>
    </View>
  );
}

export const sidebarWorkspaceRowStyles = StyleSheet.create((theme) => ({
  rowRight: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    flexShrink: 0,
  },
  shortcutBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: theme.spacing[1],
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.surface2,
    backgroundColor: theme.colors.surface0,
    flexShrink: 0,
  },
  shortcutBadgeText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    lineHeight: 14,
  },
  hidden: { opacity: 0 },
  // The time or diff ends on the rail's visible edge, past the slot's; the action overlay keeps the
  // slot's edge and its scrim reaches the text's.
  trailingText: { marginRight: TRAILING_TEXT_END_MARGIN },
  // Stays position:relative at zero width so the absolutely-positioned action keeps
  // anchoring to the same right edge whether or not the slot holds anything.
  trailingActionSlot: {
    position: "relative",
    minHeight: 20,
    flexShrink: 0,
    alignItems: "flex-end",
    justifyContent: "flex-start",
  },
  trailingActionSlotReserved: {
    position: "relative",
    minWidth: 18,
    minHeight: 20,
    flexShrink: 0,
    alignItems: "flex-end",
    justifyContent: "flex-start",
  },
  trailingActionOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "flex-start",
  },
}));

export function SidebarWorkspaceShortcutBadge({ number }: { number: number }) {
  return (
    <View style={sidebarWorkspaceRowStyles.shortcutBadge}>
      <Text style={sidebarWorkspaceRowStyles.shortcutBadgeText}>{number}</Text>
    </View>
  );
}

export type SidebarWorkspaceTrailingPresentation = "visible" | "hidden" | "absent";

/**
 * What the trailing slot shows for a row. Derived in one place because three row renderers
 * share it: the two project-mode rows and the status-mode row. The rule used to be copied
 * into each of them and immediately drifted — one call site kept hiding the diff after the
 * others stopped.
 *
 * The trailing content survives the archive action on hover and fades under the scrim instead of
 * blinking out. Touch has no hover, so its permanent kebab still hides the content outright
 * rather than scrimming an unhovered row whose background doesn't match the gradient.
 */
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
  showScrim: boolean;
  renderSlot: boolean;
  reserveSlotWidth: boolean;
} {
  const hasTrailing = hasSidebarWorkspaceTrailing({ workspace, trailing });
  const allowRowActions = hasArchiveAction && !isSelectionMode;
  // Touch permanently replaces the stats with the menu. Only temporary shortcut hints and the
  // archiving spinner conceal content while retaining its width, so desktop rows do not shift.
  const hasContent = hasTrailing && !(allowRowActions && isTouchPlatform);
  // The slot only holds width for something that permanently sits in it. Trailing content
  // does; the kebab only does on touch, where there is no hover for it to appear on and so
  // no scrim to let it overlay the title. Keeping this invariant across archiving ensures the
  // title column never changes width.
  const reserveSlotWidth = hasContent || (allowRowActions && isTouchPlatform);

  if (showArchiveIndicator) {
    return {
      trailingPresentation: hasContent ? "hidden" : "absent",
      showKebab: false,
      showArchiveButton: false,
      showArchivingSpinner: true,
      // On a pointer row without trailing content, scrim the title tail behind the spinner
      // using the row's current backdrop so the title never reflows.
      showScrim: !hasContent && !isTouchPlatform,
      renderSlot: true,
      reserveSlotWidth,
    };
  }

  const showKebab = allowRowActions && isTouchPlatform && !showShortcut;
  const showArchiveButton = allowRowActions && !isTouchPlatform && isHovered && !showShortcut;
  let trailingPresentation: SidebarWorkspaceTrailingPresentation = "absent";
  if (hasContent) trailingPresentation = showShortcut ? "hidden" : "visible";
  return {
    trailingPresentation,
    showKebab,
    showArchiveButton,
    showArchivingSpinner: false,
    showScrim: showArchiveButton,
    renderSlot: allowRowActions || hasTrailing,
    reserveSlotWidth,
  };
}

export function SidebarWorkspaceTrailingActionSlot({
  reserveWidth,
  children,
}: {
  reserveWidth: boolean;
  children: ReactNode;
}) {
  return (
    <View
      style={
        reserveWidth
          ? sidebarWorkspaceRowStyles.trailingActionSlotReserved
          : sidebarWorkspaceRowStyles.trailingActionSlot
      }
    >
      {children}
    </View>
  );
}

export function SidebarWorkspaceTrailingActionBase({
  presentation,
  children,
}: {
  presentation: SidebarWorkspaceTrailingPresentation;
  children: ReactNode;
}) {
  if (presentation === "absent") return null;
  return (
    <View
      style={[
        sidebarWorkspaceRowStyles.trailingText,
        presentation === "hidden" && sidebarWorkspaceRowStyles.hidden,
      ]}
    >
      {children}
    </View>
  );
}

export function SidebarWorkspaceTrailingActionOverlay({
  visible,
  scrimBackdrop,
  workspaceKey,
  onArchiveButtonPress,
  showArchiveIndicator = false,
  indicatorLabel,
  children,
}: {
  visible: boolean;
  /** Fade the row into the trailing action when something (the diff stat) is still rendered behind it. */
  scrimBackdrop?: SidebarSurfaceBackdrop;
  workspaceKey: string;
  /** Overlays the title without changing the row width. */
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
      <>
        {scrimBackdrop ? (
          <TrailingActionScrim
            backdrop={scrimBackdrop}
            width={SCRIM_WIDTH}
            overhang={TRAILING_TEXT_OVERHANG}
            testID="sidebar-workspace-trailing-scrim"
          />
        ) : null}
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
      </>
    );
  }
  if (!visible || (!children && !onArchiveButtonPress)) return null;
  return (
    <>
      {scrimBackdrop ? (
        <TrailingActionScrim
          backdrop={scrimBackdrop}
          width={SCRIM_WIDTH}
          overhang={TRAILING_TEXT_OVERHANG}
          testID="sidebar-workspace-trailing-scrim"
        />
      ) : null}
      <View style={sidebarWorkspaceRowStyles.trailingActionOverlay}>
        {onArchiveButtonPress ? (
          <SidebarWorkspaceArchiveButton
            workspaceKey={workspaceKey}
            onArchive={onArchiveButtonPress}
          />
        ) : null}
        {children}
      </View>
    </>
  );
}

// The status dot centres on the title's first line, so both share its line height.
const TITLE_LINE_HEIGHT = SIDEBAR_ROW_TITLE_LINE;

const styles = StyleSheet.create((theme) => ({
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
    width: 18,
    height: TITLE_LINE_HEIGHT,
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
    height: TITLE_LINE_HEIGHT,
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
  // The waiting count and the slot for the time or diff, as far apart as items on the meta line.
  workspaceTitleTrailing: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[1.5],
    flexShrink: 0,
  },
  // A row badge on the title line: centred on the line, so it never changes the row's height.
  titleLineBadge: {
    height: TITLE_LINE_HEIGHT,
    justifyContent: "center",
  },
  shortcutBadgeOverlay: {
    position: "absolute",
    top: 1,
    right: 0,
  },
  workspaceStatusDot: {
    position: "relative",
    width: densityIconBox("md"),
    height: TITLE_LINE_HEIGHT,
    borderRadius: theme.borderRadius.full,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  selectionCheckbox: {
    width: bySizing({ touch: 18, pointer: 15 }),
    height: bySizing({ touch: 18, pointer: 15 }),
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1.5,
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  selectionCheckboxChecked: {
    width: bySizing({ touch: 18, pointer: 15 }),
    height: bySizing({ touch: 18, pointer: 15 }),
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  // The title owns the first line outright now that the host, change request and CI moved
  // to the meta row, so it takes the full width the trailing slot leaves behind.
  workspaceBranchText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    lineHeight: TITLE_LINE_HEIGHT,
    opacity: 0.86,
    flex: 1,
    minWidth: 0,
  },
  workspaceTitleEditorSlot: {
    height: TITLE_LINE_HEIGHT,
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
}));
