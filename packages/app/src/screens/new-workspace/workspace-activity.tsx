import Search from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { SearchField } from "@/components/ui/search-field";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Check from "lucide-react-native/icons/check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Clock3 from "lucide-react-native/icons/clock-3";
import GitBranch from "lucide-react-native/icons/git-branch";
import Radio from "lucide-react-native/icons/radio";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Text,
  View,
  type TextInputProps,
  type FlatList as ListRef,
  type ListRenderItemInfo,
} from "react-native";
import { useRevealActiveFlatListRow } from "@/components/ui/scroll-reveal";
import { StyleSheet } from "react-native-unistyles";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { FlatList } from "@/components/ui/scroll-view";
import { StarterPrompts } from "@/composer/draft/prompt-suggestions";
import type { AgentInputDraft } from "@/composer/draft/input-draft";
import { useDirectoryDemand } from "@/hooks/use-directory-demand";
import { useSidebarWorkspaceEntries } from "@/hooks/use-sidebar-workspace-entries";
import { buildSidebarWorkspacePlacementModel } from "@/hooks/sidebar-workspaces-view-model";
import { useCompactTimeAgo } from "@/hooks/use-time-ago";
import type { HostProjectListItem } from "@/projects/host-project-model";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { type ActivityRowData, activityTime, matchActivity, workspaceActivity } from "./activity";

const states = {
  running: { label: "sidebar.statusBucket.working", icon: Radio, color: "statusDotRunning" },
  waiting: { label: "sidebar.statusBucket.waiting", icon: Clock3, color: "statusDotRunning" },
  attention: {
    label: "sidebar.statusBucket.readyToReview",
    icon: Check,
    color: "statusDotRunning",
  },
  needs_input: {
    label: "sidebar.statusBucket.needsInput",
    icon: CircleAlert,
    color: "statusDotWarning",
  },
  failed: { label: "sidebar.statusBucket.failed", icon: CircleAlert, color: "statusDotDanger" },
  done: { label: "sidebar.statusBucket.done", icon: Check, color: "foregroundMuted" },
} as const;

type Filter = "recent" | "active" | "review";
interface ActivityProps {
  serverId: string | null;
  projects: HostProjectListItem[];
  limit: number;
  compact: boolean;
  draft: AgentInputDraft | null;
}

function distinctBranch(branch: string | null | undefined, title: string) {
  return branch && branch !== title && branch !== "main" && branch !== "master" ? branch : null;
}

function openActivity(row: ActivityRowData) {
  const { serverId, workspaceId, reviewChat } = row;
  if (!reviewChat) return navigateToWorkspace({ serverId, workspaceId });
  const agentId = reviewChat.agentId;
  useWorkspaceLayoutStore.getState().unhideAgent(row.workspaceKey, agentId);
  return navigateToWorkspace({ serverId, workspaceId, target: { kind: "agent", agentId } });
}
function activityLabels(row: ActivityRowData, fallback: string) {
  const workspaceTitle = row.name || row.projectName;
  const title = row.reviewChat ? row.reviewChat.title?.trim() || fallback : workspaceTitle;
  const subtitle = row.reviewChat ? workspaceTitle : row.projectName;
  const branch = row.reviewChat ? null : distinctBranch(row.currentBranch, title);
  const testID = row.reviewChat
    ? `workbench-review-${row.reviewChat.agentId}`
    : `workbench-resume-${row.workspaceId}`;
  return { title, subtitle, branch, testID };
}

const ActivityRow = memo(function ActivityRow({
  row,
  compact,
  focused = false,
}: {
  row: ActivityRowData;
  focused?: boolean;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState(false);
  const showHover = useCallback(() => setHover(true), []);
  const clearHover = useCallback(() => setHover(false), []);
  const open = useCallback(() => openActivity(row), [row]);
  const status = states[row.statusBucket];
  const time = useCompactTimeAgo(row.reviewChat?.at ?? activityTime(row));
  const { title, subtitle, branch, testID } = activityLabels(
    row,
    t("workspace.tabs.fallback.agent"),
  );
  return (
    <View
      onPointerEnter={showHover}
      onPointerLeave={clearHover}
      style={[styles.rowSurface, hover && styles.hover, focused && styles.keyboardActive]}
    >
      <PressHighlight
        testID={testID}
        style={[styles.row, compact && styles.compactRow]}
        highlightStyle={styles.hover}
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle, t(status.label), time].filter(Boolean).join(", ")}
        onPress={open}
      >
        <View style={styles.statusIcon}>
          {row.statusBucket === "attention" ? (
            <View style={styles.unread} />
          ) : (
            <DensityIcon icon={status.icon} color={status.color} size="sm" strokeWidth={1.8} />
          )}
        </View>
        <View style={[styles.titleBlock, !compact && styles.desktopLine]}>
          <Text numberOfLines={1} style={[styles.title, !compact && styles.desktopTitle]}>
            {title}
          </Text>
          <View style={[styles.subtitle, !compact && styles.desktopSubtitle]}>
            {subtitle !== title ? (
              <Text numberOfLines={1} style={styles.project}>
                {subtitle}
              </Text>
            ) : null}
            {branch ? (
              <View style={styles.branch}>
                <DensityIcon icon={GitBranch} color="foregroundExtraMuted" size="xs" />
                <Text numberOfLines={1} style={styles.time}>
                  {branch}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={[styles.tail, compact ? styles.phoneTail : styles.desktopTail]}>
          {row.statusBucket !== "done" && (!compact || row.statusBucket !== "attention") ? (
            <Text style={styles.status} numberOfLines={1}>
              {t(status.label)}
            </Text>
          ) : null}
          <Text style={[styles.time, !compact && styles.timestamp]} numberOfLines={1}>
            {time}
          </Text>
        </View>
      </PressHighlight>
    </View>
  );
});

function rowKey(row: ActivityRowData) {
  return row.reviewChat
    ? JSON.stringify([row.workspaceKey, row.reviewChat.agentId])
    : row.workspaceKey;
}

interface ActivityListProps {
  rows: ActivityRowData[];
  limit: number;
}

// Reserve the same viewport when filtering, including an empty result. The composer
// above the list is centered as a unit and should not jump while a person is typing.
function DesktopActivityRows({
  rows,
  limit,
  activeIndex,
  query,
}: ActivityListProps & { activeIndex: number | null; query: string | null }) {
  const { t } = useTranslation();
  const ref = useRef<ListRef<ActivityRowData>>(null);
  const reveal = useRevealActiveFlatListRow({
    listRef: ref,
    itemCount: rows.length,
    activeIndex,
    // A new query may return the same rows, so a new viewability event is not guaranteed.
    listKey: query,
  });
  const viewport = useMemo(() => ({ height: limit * 48 }), [limit]);
  const renderRow = useCallback(
    ({ item, index }: ListRenderItemInfo<ActivityRowData>) => (
      <ActivityRow row={item} compact={false} focused={activeIndex === index} />
    ),
    [activeIndex],
  );
  const empty = useCallback(
    () => <Text style={styles.noResults}>{t("shell.commandCenter.noMatches")}</Text>,
    [t],
  );
  return (
    <FlatList
      ref={ref}
      style={viewport}
      data={rows}
      extraData={activeIndex}
      renderItem={renderRow}
      keyExtractor={rowKey}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={limit}
      windowSize={5}
      ListEmptyComponent={empty}
      testID="workbench-scroll"
      viewabilityConfig={reveal.viewabilityConfig}
      onViewableItemsChanged={reveal.onViewableItemsChanged}
      onLayout={reveal.onLayout}
      onContentSizeChange={reveal.onContentSizeChange}
      onScrollToIndexFailed={reveal.onScrollToIndexFailed}
    />
  );
}

// Keep a single vertical scroller above the phone's input dock.
function PhoneActivityRows({ rows, limit }: ActivityListProps) {
  const { t } = useTranslation();
  const [extra, setExtra] = useState(0);
  const showMore = useCallback(() => setExtra((value) => value + limit), [limit]);
  if (!rows.length)
    return <Text style={styles.noResults}>{t("shell.commandCenter.noMatches")}</Text>;
  const count = limit + extra;
  const remaining = Math.min(limit, rows.length - count);
  return (
    <>
      {rows.slice(0, count).map((row) => (
        <ActivityRow key={rowKey(row)} row={row} compact />
      ))}
      {remaining > 0 ? (
        <PressHighlight
          testID="workbench-show-more"
          accessibilityRole="button"
          style={styles.more}
          highlightStyle={styles.hover}
          onPress={showMore}
        >
          <Text style={styles.filterText}>
            {t("sidebar.workspace.actions.showMoreCount", { count: remaining })}
          </Text>
          <DensityIcon icon={ChevronDown} size="sm" color="foregroundMuted" />
        </PressHighlight>
      ) : null}
    </>
  );
}

function ActivityFilter({
  name,
  count,
  selected,
  setTab,
}: {
  name: Filter;
  count: number;
  selected: boolean;
  setTab: (filter: Filter) => void;
}) {
  const { t } = useTranslation();
  const buttonState = useMemo(() => ({ selected }), [selected]);
  const toggle = useCallback(() => setTab(selected ? "recent" : name), [name, selected, setTab]);
  if (!count) return null;
  const label = name === "recent" ? t("workbench.recentTab") : t(`workbench.${name}`);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityState={buttonState}
      aria-pressed={selected}
      accessibilityLabel={`${label} ${count}`}
      testID={`workbench-${name}`}
      style={styles.filter}
      highlightStyle={styles.hover}
      onPress={toggle}
    >
      <Text style={[styles.filterText, selected && styles.filterActive]} numberOfLines={1}>
        {label}
      </Text>
      {name !== "recent" ? (
        <Text style={[styles.count, selected && styles.selectedCount]} numberOfLines={1}>
          {count}
        </Text>
      ) : null}
      {selected ? <View style={styles.underline} /> : null}
    </PressHighlight>
  );
}

function useActivitySearch(
  rows: ActivityRowData[],
  query: string | null,
  setQuery: (text: string | null) => void,
) {
  const [position, setPosition] = useState(0);
  const activeIndex = rows.length && query !== null ? Math.min(position, rows.length - 1) : null;
  const update = useCallback(
    (next: string | null) => {
      setPosition(0);
      setQuery(next);
    },
    [setQuery],
  );
  const handleKey = useCallback<NonNullable<TextInputProps["onKeyPress"]>>(
    (event) => {
      const key = event.nativeEvent.key;
      if ("isComposing" in event.nativeEvent && event.nativeEvent.isComposing) return;
      if (key === "Escape") {
        event.preventDefault();
        update(null);
        return;
      }
      if (activeIndex === null || (key !== "ArrowUp" && key !== "ArrowDown")) return;
      event.preventDefault();
      setPosition((activeIndex + (key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
    },
    [activeIndex, update, rows.length],
  );
  const jump = useCallback(() => {
    const row = activeIndex === null ? null : rows[activeIndex];
    if (row) openActivity(row);
  }, [rows, activeIndex]);
  const toggle = useCallback(() => update(query === null ? "" : null), [query, update]);
  return { update, toggle, jump, handleKey, activeIndex };
}

export function WorkspaceActivity({ serverId, projects, limit, compact, draft }: ActivityProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Filter>("recent");
  const [query, setQuery] = useState<string | null>(null);
  useDirectoryDemand(serverId);
  const placements = useMemo(
    () =>
      buildSidebarWorkspacePlacementModel({ projects }).workspaces.filter(
        (item) => item.serverId === serverId,
      ),
    [projects, serverId],
  );
  const entries = useSidebarWorkspaceEntries(placements);
  const activity = useMemo(() => workspaceActivity(entries.values()), [entries]);
  const filter = activity[tab].length > 0 ? tab : "recent";
  const rows = useMemo(
    () => (query === null ? activity[filter] : matchActivity(activity[filter], query)),
    [activity, filter, query],
  );
  const search = useActivitySearch(rows, query, setQuery);
  if (!activity.recent.length) {
    if (!draft || (!compact && limit < 3)) return null;
    return (
      <View style={compact ? undefined : styles.launcherSpace}>
        <StarterPrompts draft={draft} />
      </View>
    );
  }
  return (
    <View style={[styles.section, compact && styles.compactSection]} testID="workbench-activity">
      <View style={styles.caption}>
        {query === null ? (
          <View style={styles.filters}>
            {(["recent", "active", "review"] as const).map((name) => (
              <ActivityFilter
                key={name}
                name={name}
                count={activity[name].length}
                selected={filter === name}
                setTab={setTab}
              />
            ))}
          </View>
        ) : (
          <View style={styles.query}>
            <SearchField
              testID="workbench-query"
              placeholder={t("shell.commandCenter.workspacePlaceholder")}
              clearAccessibilityLabel={t("shell.commandCenter.clearSearch")}
              value={query}
              onChangeText={search.update}
              onSubmitEditing={search.jump}
              onKeyPress={search.handleKey}
              autoFocus
              fullWidth
              size="sm"
            />
          </View>
        )}
        <ToolbarButton
          testID="workbench-search"
          label={
            query === null
              ? t("shell.commandCenter.workspacePlaceholder")
              : t("common.actions.close")
          }
          onPress={search.toggle}
          size={compact ? "large" : "small"}
          round
        >
          <DensityIcon icon={query === null ? Search : X} size="md" color="foregroundMuted" />
        </ToolbarButton>
      </View>
      {compact ? (
        <PhoneActivityRows key={query === null ? filter : "matches"} rows={rows} limit={limit} />
      ) : (
        <DesktopActivityRows
          key={query === null ? filter : "matches"}
          rows={rows}
          limit={Math.min(limit, Math.max(activity.recent.length, activity.review.length))}
          query={query}
          activeIndex={search.activeIndex}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginHorizontal: theme.spacing[4], marginTop: theme.spacing[6], flexShrink: 1 },
  compactSection: { marginTop: 0 },
  // Keep the centered editor still when typing dismisses the three suggestions.
  launcherSpace: { minHeight: 3 * 48 + theme.spacing[3] + 2 * theme.borderWidth[1] },
  caption: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    gap: theme.spacing[2],
    marginBottom: theme.spacing[1],
  },
  filters: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    marginLeft: -theme.spacing[2],
  },
  query: { flex: 1, minWidth: 0 },
  noResults: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
    paddingVertical: theme.spacing[6],
  },
  more: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
  },
  filter: {
    minHeight: 44,
    paddingHorizontal: theme.spacing[2],
    flexDirection: "row",
    alignItems: "center",
    borderRadius: theme.borderRadius.lg,
    gap: theme.spacing[1.5],
    flexShrink: 1,
  },
  underline: {
    position: "absolute",
    left: theme.spacing[2],
    right: theme.spacing[2],
    bottom: theme.spacing[1],
    height: 2,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foreground,
  },
  selectedCount: { backgroundColor: theme.colors.surfaceHover, color: theme.colors.foreground },
  keyboardActive: { backgroundColor: theme.colors.surfaceSelected },
  unread: {
    height: 7,
    width: 7,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.statusDotRunning,
  },
  filterText: { fontSize: theme.fontSize.base, color: theme.colors.foregroundMuted, flexShrink: 1 },
  filterActive: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
  count: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    minWidth: 20,
    paddingHorizontal: theme.spacing[1],
    textAlign: "center",
    lineHeight: 20,
    borderRadius: theme.borderRadius.full,
    overflow: "hidden",
    backgroundColor: theme.colors.surfaceSelected,
  },
  rowSurface: { borderRadius: theme.borderRadius.lg, overflow: "hidden" },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  compactRow: { minHeight: 62, gap: theme.spacing[2], paddingHorizontal: theme.spacing[1] },
  hover: { backgroundColor: theme.colors.surfaceHover },
  statusIcon: { width: 16, alignItems: "center", justifyContent: "center" },
  titleBlock: { flex: 1, gap: theme.spacing[1], minWidth: 0 },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  desktopLine: { flexDirection: "row", alignItems: "center", gap: theme.spacing[4] },
  desktopTitle: { flex: 1.6, minWidth: 0 },
  desktopSubtitle: { flex: 1, minWidth: 0 },
  subtitle: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  project: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
  branch: { flexDirection: "row", gap: theme.spacing[1], flexShrink: 1, alignItems: "center" },
  tail: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    maxWidth: "32%",
    justifyContent: "flex-end",
  },
  desktopTail: { width: 168 },
  phoneTail: { flexDirection: "column", alignItems: "flex-end", gap: theme.spacing[1] },
  time: {
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },
  timestamp: { width: 64, textAlign: "right" },
  status: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
}));
