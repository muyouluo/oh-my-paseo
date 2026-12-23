import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Clock3 from "lucide-react-native/icons/clock-3";
import MailOpen from "lucide-react-native/icons/mail-open";
import Radio from "lucide-react-native/icons/radio";
import Search from "lucide-react-native/icons/search";
import Unplug from "lucide-react-native/icons/unplug";
import Workflow from "lucide-react-native/icons/workflow";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type ListRenderItemInfo } from "react-native";
import X from "lucide-react-native/icons/x";
import Svg, { G, Circle } from "react-native-svg";
import { HostStatusIcon } from "@/hosts/host-status-icon";
import type { Theme } from "@/styles/theme";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useProviderIcon } from "@/components/provider-icons";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { FlatList, ScrollView } from "@/components/ui/scroll-view";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useCompactTimeAgo } from "@/hooks/use-time-ago";
import type { Conversation, Clip } from "./model";
import { SourceNumber } from "./studio";

export type Filter = "all" | "review" | "active";
export function needsReview(c: Conversation) {
  return (
    c.online && (c.status === "attention" || c.status === "failed" || c.status === "needs_input")
  );
}
export function isActive(c: Conversation) {
  return c.online && (c.status === "running" || c.status === "waiting");
}

const states = {
  running: ["sidebar.statusBucket.working", Radio, "statusDotRunning"],
  waiting: ["sidebar.statusBucket.waiting", Clock3, "statusDotRunning"],
  attention: ["sidebar.statusBucket.readyToReview", MailOpen, "statusDotSuccess"],
  needs_input: ["sidebar.statusBucket.needsInput", CircleAlert, "statusDotWarning"],
  failed: ["sidebar.statusBucket.failed", CircleAlert, "statusDotDanger"],
  done: ["sidebar.statusBucket.done", CircleCheck, "foregroundMuted"],
  offline: ["common.connectionStatus.offline", Unplug, "foregroundMuted"],
} as const;

export function State({ row }: { row: Conversation }) {
  const { t } = useTranslation();
  const [label, icon, color] = states[row.online ? row.status : "offline"];
  return (
    <View style={styles.line}>
      <DensityIcon icon={icon} color={color} size="xs" />
      <Text numberOfLines={1} style={styles.meta}>
        {t(label)}
      </Text>
    </View>
  );
}

const Row = memo(function Row({
  row,
  selected,
  index,
  select,
}: {
  row: Conversation;
  selected: boolean;
  index: number;
  select: (key: string) => void;
}) {
  const [hover, setHover] = useState(false);
  const provider = useProviderIcon(row.agent.provider, row.serverId);
  const { t } = useTranslation();
  const elapsed = useCompactTimeAgo(row.at);
  const time = elapsed === "now" ? t("devices.time.justNow") : elapsed;
  const enter = useCallback(() => setHover(true), []);
  const leave = useCallback(() => setHover(false), []);
  const choose = useCallback(() => select(row.key), [select, row.key]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View
      onPointerEnter={enter}
      onPointerLeave={leave}
      style={[styles.wrap, hover && styles.hover, selected && styles.selected]}
    >
      <PressHighlight
        accessibilityRole="button"
        accessibilityState={accessibilityState}
        testID={`relay-row-${row.agent.id}`}
        style={styles.row}
        highlightStyle={styles.hover}
        onPress={choose}
      >
        <View style={styles.logo}>
          {index >= 0 ? (
            <SourceNumber index={index} />
          ) : (
            <DensityIcon icon={provider} color="foreground" size="md" />
          )}
        </View>
        <View style={styles.name}>
          <View style={styles.line}>
            <Text style={styles.title} numberOfLines={1}>
              {row.title}
            </Text>
            <Text style={styles.time}>{time}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.sub} numberOfLines={1}>
              {row.host} · {row.name === row.title ? row.project : row.name}
            </Text>
            <State row={row} />
          </View>
        </View>
      </PressHighlight>
    </View>
  );
});

function rowKey(row: Conversation) {
  return row.key;
}

export interface HostSummary {
  serverId: string;
  label: string;
  online: boolean;
  total: number;
  review: number;
  active: number;
}

export function hostSummary(
  hosts: readonly { serverId: string; label: string }[],
  statuses: ReadonlyMap<string, string | undefined>,
  rows: Conversation[],
): HostSummary[] {
  const result = hosts.map(({ serverId, label }) => ({
    serverId,
    label,
    online: statuses.get(serverId) === "online",
    total: 0,
    review: 0,
    active: 0,
  }));
  const byId = new Map(result.map((host) => [host.serverId, host]));
  for (const row of rows) {
    const host = byId.get(row.serverId);
    if (!host) continue;
    host.total++;
    if (needsReview(row)) host.review++;
    if (isActive(row)) host.active++;
  }
  return result;
}

const ringColors = (theme: Theme) => ({
  activeColor: theme.colors.statusDotRunning,
  reviewColor: theme.colors.statusDotWarning,
  track: theme.colors.surfaceSelected,
});

const HostRing = withUnistyles(function HostRing({
  host,
  activeColor,
  reviewColor,
  track,
}: {
  host: HostSummary;
  activeColor: string;
  reviewColor: string;
  track: string;
}) {
  const length = 2 * Math.PI * 15;
  const review = (length * host.review) / Math.max(1, host.total);
  const active = (length * host.active) / Math.max(1, host.total);
  return (
    <View style={styles.ring}>
      <View style={styles.track}>
        <Svg width={34} height={34} viewBox="0 0 34 34">
          <G transform="rotate(-90 17 17)" strokeWidth={2.5} fill="none">
            <Circle cx={17} cy={17} r={15} stroke={track} />
            {review > 0 ? (
              <Circle
                cx={17}
                cy={17}
                r={15}
                stroke={reviewColor}
                strokeDasharray={[review, length]}
              />
            ) : null}
            {active > 0 ? (
              <Circle
                cx={17}
                cy={17}
                r={15}
                stroke={activeColor}
                strokeDasharray={[active, length]}
                strokeDashoffset={-review}
              />
            ) : null}
          </G>
        </Svg>
      </View>
      <HostStatusIcon serverId={host.serverId} />
    </View>
  );
});

function HostFilter({
  host,
  selected,
  onHost,
}: {
  host: HostSummary;
  selected: boolean;
  onHost: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const pick = useCallback(
    () => onHost(selected ? null : host.serverId),
    [host.serverId, selected, onHost],
  );
  const state = useMemo(() => ({ selected }), [selected]);
  const [hover, setHover] = useState(false);
  const enter = useCallback(() => setHover(true), []);
  const leave = useCallback(() => setHover(false), []);
  let summary = `${t("relayDesk.all")} ${host.total}`;
  if (!host.online) summary = t("common.connectionStatus.offline");
  else if (host.review) summary = `${t("workbench.review")} ${host.review}`;
  else if (host.active) summary = `${t("workbench.active")} ${host.active}`;
  return (
    <View
      onPointerEnter={enter}
      onPointerLeave={leave}
      style={[styles.hostBox, hover && styles.hover, selected && styles.chosen]}
    >
      <PressHighlight
        testID={`relay-host-${host.serverId}`}
        accessibilityRole="button"
        accessibilityLabel={`${host.label} · ${summary}`}
        accessibilityState={state}
        onPress={pick}
        style={styles.hostButton}
        highlightStyle={styles.hover}
      >
        <HostRing host={host} uniProps={ringColors} />
        <View style={styles.hostInfo}>
          <Text style={styles.hostTitle} numberOfLines={1}>
            {host.label}
          </Text>
          <Text style={[styles.meta, host.review > 0 && styles.warn]} numberOfLines={1}>
            {summary}
          </Text>
        </View>
        {selected ? <DensityIcon icon={X} size="xs" color="foregroundMuted" /> : null}
      </PressHighlight>
    </View>
  );
}

interface ListProps {
  hostRows: HostSummary[];
  hostId: string | null;
  onHost: (serverId: string | null) => void;
  rows: Conversation[];
  selected: string | undefined;
  select: (key: string) => void;
  loading: boolean;
  query: string;
  onQuery: (next: string) => void;
  filter: Filter;
  onFilter: (next: Filter) => void;
  review: number;
  active: number;
  clips: Clip[];
}

function EmptyResults({ loading, query, filter }: Pick<ListProps, "loading" | "query" | "filter">) {
  const { t } = useTranslation();
  const searching = query.trim().length > 0;
  let label = t("common.empty.noResults");
  if (loading) label = t("common.loading");
  else if (searching) label = t("shell.commandCenter.noMatches");
  else if (filter === "all") label = t("relayDesk.empty");
  return (
    <View style={styles.placeholder}>
      <DensityIcon icon={searching ? Search : Workflow} size="lg" color="foregroundMuted" />
      <Text style={styles.empty} accessibilityLiveRegion="polite">
        {label}
      </Text>
    </View>
  );
}

export function ConversationList({
  hostRows,
  hostId,
  onHost,
  rows,
  selected,
  select,
  loading,
  query,
  onQuery,
  filter,
  onFilter,
  review,
  active,
  clips,
}: ListProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const options = useMemo<SegmentedControlOption<Filter>[]>(
    () => [
      { value: "all", label: t("relayDesk.all"), testID: "relay-all" },
      { value: "review", label: `${t("workbench.review")} ${review}`, testID: "relay-review" },
      { value: "active", label: `${t("workbench.active")} ${active}`, testID: "relay-active" },
    ],
    [t, review, active],
  );
  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<Conversation>) => (
      <Row
        row={item}
        select={select}
        selected={selected === item.key}
        index={clips.findIndex((c) => c.key === item.key)}
      />
    ),
    [select, selected, clips],
  );
  const empty =
    rows.length === 0 ? <EmptyResults loading={loading} query={query} filter={filter} /> : null;
  return (
    <>
      <View style={[styles.list, compact ? styles.phone : styles.rail]}>
        <View style={styles.tools}>
          {hostRows.length > 1 ? (
            <ScrollView
              horizontal
              style={styles.hostBar}
              contentContainerStyle={styles.hostList}
              keyboardShouldPersistTaps="handled"
            >
              {hostRows.map((host) => (
                <HostFilter
                  key={host.serverId}
                  host={host}
                  onHost={onHost}
                  selected={host.serverId === hostId}
                />
              ))}
            </ScrollView>
          ) : null}
          <SearchField
            fullWidth
            value={query}
            onChangeText={onQuery}
            placeholder={t("relayDesk.search")}
            clearAccessibilityLabel={t("shell.commandCenter.clearSearch")}
            testID="relay-search"
          />
          <SegmentedControl
            fill
            size="sm"
            options={options}
            value={filter}
            onValueChange={onFilter}
          />
        </View>
        {rows.length > 0 && (
          <FlatList
            data={rows}
            keyExtractor={rowKey}
            keyboardShouldPersistTaps="handled"
            style={styles.scroll}
            contentContainerStyle={styles.inner}
            renderItem={renderRow}
          />
        )}
        {compact && empty}
      </View>
      {!compact && empty}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { backgroundColor: theme.colors.surface1 },
  phone: { flex: 1, minWidth: 0 },
  rail: {
    width: "34%",
    minWidth: 290,
    maxWidth: 380,
    borderRightWidth: 1,
    borderColor: theme.colors.border,
  },
  hostBar: { flexGrow: 0, flexShrink: 0 },
  hostList: { flexGrow: 1, gap: theme.spacing[2] },
  hostBox: {
    flexGrow: 1,
    flexBasis: 126,
    minWidth: 126,
    backgroundColor: theme.colors.surface0,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  hostButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
  },
  hostTitle: {
    fontWeight: theme.fontWeight.semibold,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  hostInfo: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  chosen: { borderColor: theme.colors.accentBright },
  warn: { color: theme.colors.statusWarning },
  ring: { alignItems: "center", justifyContent: "center", width: 34, height: 34 },
  track: { position: "absolute", top: 0, left: 0 },
  tools: { padding: theme.spacing[4], gap: theme.spacing[3] },
  scroll: { flex: 1, minHeight: 0 },
  inner: {
    paddingHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[3],
    gap: theme.spacing[1],
  },
  wrap: { borderRadius: theme.borderRadius.lg, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  hover: { backgroundColor: theme.colors.surfaceHover },
  selected: { backgroundColor: theme.colors.surfaceSelected },
  logo: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
  },
  name: { flex: 1, minWidth: 0, gap: theme.spacing[1.5] },
  line: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1.5] },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  meta: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  sub: { flex: 1, minWidth: 0, fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  time: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    fontVariant: ["tabular-nums"],
  },
  placeholder: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[6],
  },
  empty: {
    maxWidth: 360,
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));
