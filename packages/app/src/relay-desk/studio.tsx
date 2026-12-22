import ArrowRight from "lucide-react-native/icons/arrow-right";
import GitMerge from "lucide-react-native/icons/git-merge";
import ListChecks from "lucide-react-native/icons/list-checks";
import Monitor from "lucide-react-native/icons/monitor";
import ScanSearch from "lucide-react-native/icons/scan-search";
import SquarePen from "lucide-react-native/icons/square-pen";
import X from "lucide-react-native/icons/x";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useMarkdownParserReady } from "@/components/markdown/parser-ready";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { useProviderIcon } from "@/components/provider-icons";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxItem, type ComboboxProps } from "@/components/ui/combobox";
import { ComboboxTrigger, type ComboboxTriggerState } from "@/components/ui/combobox-trigger";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { ScrollView } from "@/components/ui/scroll-view";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import {
  identityColor,
  identityForeground,
  identityTint,
  type IdentityColorName,
} from "@/styles/identity-colors";
import { SPACING, type Theme } from "@/styles/theme";
import { inlineUnistylesStyle } from "@/styles/unistyles-inline-style";
import { formatMessageTimestamp } from "@/utils/time";
import type { Clip, Destination, Intent } from "./model";

interface StudioProps {
  clips: Clip[];
  destinations: Destination[];
  onRemove: (key: string) => void;
  onDraft: (target: Destination, intent: Intent) => void;
}

function ordinal(index: number) {
  return String(index + 1).padStart(2, "0");
}

const tones = ["violet", "teal", "orange", "blue"] as const;
const PANE_MIN_WIDTH = 264;

export function SourceNumber({ index }: { index: number }) {
  return (
    <Text style={[styles.number, styles.tone(tones[index])]} numberOfLines={1} adjustsFontSizeToFit>
      {ordinal(index)}
    </Text>
  );
}

interface RouteProps {
  clips: Clip[];
  width: number;
  destination: number;
  colors: string[];
  accent: string;
}

const routeColors = (theme: Theme) => ({
  colors: tones.map((tone) => identityForeground(tone, theme.colorScheme)),
  accent: theme.colors.accentBright,
});

const SourceRoutes = withUnistyles(function SourceRoutes({
  clips,
  width,
  destination,
  colors,
  accent,
}: RouteProps) {
  return (
    <Svg width="100%" height={28}>
      {clips.map((clip, index) => {
        const start = (width * (index + 0.5)) / clips.length;
        return (
          <G key={clip.key}>
            <Path
              d={`M${start} 6 C${start} 24 ${destination} 4 ${destination} 22`}
              stroke={colors[index]}
              strokeOpacity={0.65}
              strokeWidth={1.5}
              fill="none"
            />
            <Circle cx={start} cy={6} r={6} fill={colors[index]} opacity={0.13} />
            <Circle cx={start} cy={6} r={3} fill={colors[index]} />
          </G>
        );
      })}
      <Circle cx={destination} cy={22} r={6} fill={accent} opacity={0.15} />
      <Circle cx={destination} cy={22} r={3.5} fill={accent} />
    </Svg>
  );
});

interface SourceProps {
  clip: Clip;
  index: number;
  narrow: boolean;
  onRemove: StudioProps["onRemove"];
}

function Source({ clip, index, narrow, onRemove }: SourceProps) {
  const { t } = useTranslation();
  const Provider = useProviderIcon(clip.provider, clip.serverId);
  const ready = useMarkdownParserReady();
  const time = new Date(clip.timestamp);
  const timestamp = Number.isNaN(time.getTime()) ? clip.timestamp : formatMessageTimestamp(time);
  const remove = useCallback(() => onRemove(clip.key), [clip.key, onRemove]);
  const place = (
    <Text style={styles.place} numberOfLines={1}>
      {!narrow && "·  "}
      {clip.host} / {clip.workspace}
    </Text>
  );
  return (
    <View style={styles.column} testID={`relay-source-${index + 1}`}>
      <View style={[styles.sourceHeading, styles.rule(tones[index])]}>
        <View pointerEvents="none" style={[styles.shade, styles.tint(tones[index])]} />
        <View style={styles.line}>
          <SourceNumber index={index} />
          <Text style={styles.title} numberOfLines={1}>
            {clip.title}
          </Text>
          <ToolbarButton
            testID={`relay-remove-${index + 1}`}
            label={`${t("relayDesk.remove")} · ${ordinal(index)}`}
            onPress={remove}
          >
            <DensityIcon icon={X} size="sm" color="foregroundMuted" />
          </ToolbarButton>
        </View>
        <View style={styles.byline}>
          <DensityIcon icon={Provider} size="sm" color="foregroundMuted" />
          <Text style={styles.sourceLabel} numberOfLines={1}>
            {clip.provider}
          </Text>
          {narrow ? null : place}
          <Text style={styles.time} numberOfLines={1}>
            {timestamp}
          </Text>
        </View>
        {narrow ? place : null}
      </View>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
        {ready ? (
          <MarkdownRenderer
            text={clip.text}
            selectable
            destinations="https"
            forgeShorthand={false}
          />
        ) : (
          <Text style={styles.caption}>{t("common.loading")}</Text>
        )}
      </ScrollView>
    </View>
  );
}

interface ReadingTableProps extends Pick<StudioProps, "clips" | "onRemove"> {
  width: number;
}

function ReadingTable({ clips, onRemove, width }: ReadingTableProps) {
  const compact = useIsCompactFormFactor();
  const [page, setPage] = useState(clips[0].key);
  const tabWidth = (width - SPACING[6] * 2) / clips.length - SPACING[8];
  const pages = useMemo(
    () =>
      clips.map((clip, index) => ({
        label: clip.title,
        icon: () => (
          <View
            style={[
              styles.line,
              inlineUnistylesStyle({ maxWidth: Math.max(SPACING[6], tabWidth) }),
            ]}
          >
            <SourceNumber index={index} />
            {tabWidth > 100 ? (
              <Text numberOfLines={1} style={styles.pageTitle}>
                {clip.title}
              </Text>
            ) : null}
          </View>
        ),
        value: clip.key,
        testID: `relay-page-${index + 1}`,
      })),
    [clips, tabWidth],
  );
  if (compact) {
    const index = Math.max(
      0,
      clips.findIndex((clip) => clip.key === page),
    );
    const clip = clips[index];
    return (
      <View style={styles.fill}>
        <Source key={clip.key} clip={clip} index={index} narrow onRemove={onRemove} />
        {clips.length > 1 ? (
          <SegmentedControl
            options={pages}
            value={clip.key}
            onValueChange={setPage}
            fill
            hideLabels
            variant="pills"
            style={styles.pages}
          />
        ) : null}
      </View>
    );
  }
  // A horizontal scroll view offers unbounded width. Give each document the same
  // measured share before Markdown gets to size itself to its longest paragraph.
  const overflow = width > 0 && width < PANE_MIN_WIDTH * clips.length;
  const pane = overflow ? styles.scrollPane : styles.fill;
  const columns = clips.map((clip, index) => (
    <View key={clip.key} style={[styles.pane, pane, index > 0 && styles.divider]}>
      <Source clip={clip} index={index} narrow={width / clips.length < 410} onRemove={onRemove} />
    </View>
  ));
  if (overflow)
    return (
      <ScrollView horizontal style={styles.fill}>
        {columns}
      </ScrollView>
    );
  return <View style={styles.table}>{columns}</View>;
}

interface DestinationPickerProps {
  destinations: Destination[];
  selected: Destination | undefined;
  onSelect: (key: string) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

function pickerStyle({ hovered, pressed, focused }: ComboboxTriggerState) {
  return [styles.picker, hovered && styles.hover, (pressed || focused) && styles.focus];
}

function DestinationPicker({ destinations, selected, onSelect, onLayout }: DestinationPickerProps) {
  const { t } = useTranslation();
  const anchor = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const showPicker = useCallback(() => setOpen(true), []);
  const options = useMemo(
    () =>
      destinations.map((target) => ({
        id: target.key,
        label: `${target.host} · ${target.name}`,
        description: `${target.project} · ${target.directory}`,
        searchText: [target.host, target.name, target.project, target.directory].join(" "),
      })),
    [destinations],
  );
  const workspaceIds = useMemo(
    () => new Map(destinations.map((target) => [target.key, target.workspaceId])),
    [destinations],
  );
  const renderOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, ...props }) => (
      <ComboboxItem
        {...props}
        testID={`relay-target-${workspaceIds.get(option.id)}`}
        label={option.label}
        description={option.description}
        descriptionLines={2}
        kind="directory"
      />
    ),
    [workspaceIds],
  );
  const label = selected ? `${selected.host} · ${selected.name}` : t("relayDesk.selectWorkspace");
  return (
    <>
      <ComboboxTrigger
        ref={anchor}
        block
        style={pickerStyle}
        onPress={showPicker}
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityLabel={`${t("relayDesk.destination")} ${label}`}
        testID="relay-destination"
      >
        <DensityIcon icon={Monitor} size="sm" color="foregroundMuted" />
        {selected ? (
          <View style={styles.address}>
            <Text style={styles.host} numberOfLines={1}>
              {selected.host}
            </Text>
            <Text style={styles.caption}>/</Text>
            <Text style={styles.target} numberOfLines={1}>
              {selected.name}
            </Text>
          </View>
        ) : (
          <Text style={styles.target} numberOfLines={1}>
            {label}
          </Text>
        )}
      </ComboboxTrigger>
      <Combobox
        open={open}
        onOpenChange={setOpen}
        anchorRef={anchor}
        title={t("relayDesk.selectWorkspace")}
        searchPlaceholder={t("relayDesk.findWorkspace")}
        options={options}
        value={selected?.key ?? ""}
        emptyText={destinations.length ? t("common.empty.noResults") : t("relayDesk.noOnline")}
        renderOption={renderOption}
        onSelect={onSelect}
        desktopPlacement="top-start"
        desktopMinWidth={360}
        presentation="push"
      />
    </>
  );
}

const intentIcons = { review: ScanSearch, synthesize: GitMerge, continue: ListChecks };
const intents: Intent[] = ["review", "synthesize", "continue"];

export function Studio({ clips, destinations, onRemove, onDraft }: StudioProps) {
  const { t } = useTranslation();
  const { width, height } = useViewportSnapshot();
  const stacked = width < 930;
  const narrow = width < 384;
  const [deskWidth, setDeskWidth] = useState(0);
  const [endpoint, setEndpoint] = useState(0);
  const measureDesk = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (layout.width > 0) setDeskWidth(layout.width);
  }, []);
  const measurePicker = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (layout.width > 0) setEndpoint(layout.x + layout.width / 2);
  }, []);
  // The inlets line up with each column only while they all fit without horizontal scrolling.
  const showRoutes =
    !stacked && height >= 700 && clips.length > 1 && deskWidth >= PANE_MIN_WIDTH * clips.length;
  const [intent, setIntent] = useState<Intent>("review");
  // A disappearing target must never redirect a draft to another machine.
  const [choice, setChoice] = useState(() => {
    const source = clips[0];
    return destinations.find(
      (target) => target.serverId === source.serverId && target.workspaceId === source.workspaceId,
    );
  });
  const select = useCallback(
    (key: string) => {
      setChoice(destinations.find((target) => target.key === key));
    },
    [destinations],
  );
  const target = destinations.find(
    (destination) => destination.key === choice?.key && destination.directory === choice.directory,
  );
  const remote = target && clips.some((clip) => clip.serverId !== target.serverId);
  const options = useMemo<SegmentedControlOption<Intent>[]>(
    () =>
      intents.map((value) => {
        const Icon = intentIcons[value];
        return {
          label: t(`relayDesk.${value}`),
          value,
          testID: `relay-intent-${value}`,
          icon: stacked ? undefined : (props) => <Icon {...props} />,
        };
      }),
    [stacked, t],
  );
  const draft = useCallback(() => {
    if (target) onDraft(target, intent);
  }, [intent, onDraft, target]);
  const hint = remote ? t("relayDesk.remoteHint") : t("relayDesk.draftHint");
  const actions = (
    <>
      <DestinationPicker
        destinations={destinations}
        selected={target}
        onSelect={select}
        onLayout={stacked ? undefined : measurePicker}
      />
      <Button
        variant="default"
        leftIcon={SquarePen}
        onPress={draft}
        disabled={!target}
        testID="relay-draft"
      >
        {t("relayDesk.draft")}
      </Button>
    </>
  );

  return (
    <View testID="relay-studio" style={styles.fill} onLayout={measureDesk}>
      <ReadingTable clips={clips} onRemove={onRemove} width={deskWidth} />
      <View style={[styles.dock, showRoutes && styles.wired]}>
        {showRoutes && endpoint > 0 ? (
          <View pointerEvents="none">
            <SourceRoutes
              clips={clips}
              width={deskWidth}
              destination={endpoint}
              uniProps={routeColors}
            />
          </View>
        ) : null}
        <View style={[styles.controls, stacked && styles.stacked, narrow && styles.narrow]}>
          <SegmentedControl
            options={options}
            value={intent}
            onValueChange={setIntent}
            fill={stacked}
          />
          {!stacked && <DensityIcon icon={ArrowRight} size="md" color="foregroundMuted" />}
          {stacked && !narrow ? <View style={styles.line}>{actions}</View> : actions}
        </View>
        <Text
          style={[styles.hint, stacked && styles.center, remote && styles.warning]}
          accessibilityLiveRegion="polite"
        >
          {destinations.length ? hint : t("relayDesk.noOnline")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  table: { flex: 1, minHeight: 0, width: "100%", flexDirection: "row" },
  pane: { overflow: "hidden" },
  scrollPane: { width: PANE_MIN_WIDTH, flexShrink: 0 },
  divider: { borderStartWidth: 1, borderStartColor: theme.colors.border },
  column: { flex: 1, minWidth: 0, minHeight: 0, width: "100%" },
  sourceHeading: {
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[6],
    paddingVertical: theme.spacing[4],
    borderTopWidth: 2,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  number: {
    width: theme.spacing[6],
    lineHeight: theme.spacing[6],
    textAlign: "center",
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.palette.white,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 0,
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
  },
  tone: (name: IdentityColorName) => ({
    backgroundColor: identityForeground(name, "light"),
  }),
  shade: { ...StyleSheet.absoluteFill, opacity: theme.opacity[50] },
  rule: (name: IdentityColorName) => ({ borderTopColor: identityColor(name) }),
  tint: (name: IdentityColorName) => ({ backgroundColor: identityTint(name, theme.colorScheme) }),
  title: {
    flex: 1,
    fontSize: theme.fontSize.lg,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.semibold,
  },
  byline: { flexDirection: "row", alignItems: "center", minWidth: 0, gap: theme.spacing[1.5] },
  sourceLabel: {
    maxWidth: "40%",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  place: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  time: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginStart: "auto",
    fontVariant: ["tabular-nums"],
    maxWidth: "40%",
  },
  caption: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  content: { padding: theme.spacing[6], width: "100%", maxWidth: 760, alignSelf: "center" },
  line: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], minWidth: 0 },
  pages: { marginHorizontal: theme.spacing[6], marginBottom: theme.spacing[2] },
  pageTitle: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  dock: {
    paddingVertical: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
  },
  wired: { paddingTop: theme.spacing[2] },
  controls: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
    paddingHorizontal: theme.spacing[6],
  },
  narrow: { paddingHorizontal: theme.spacing[3] },
  stacked: { flexDirection: "column", gap: theme.spacing[2], alignItems: "stretch" },
  picker: {
    flex: 1,
    minWidth: 0,
    minHeight: CONTROL_HEIGHTS.md,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface0,
  },
  hover: { backgroundColor: theme.colors.surfaceHover },
  focus: { borderColor: theme.colors.borderFocus },
  address: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  host: { maxWidth: "44%", color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  target: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "right",
    paddingHorizontal: theme.spacing[6],
  },
  center: { textAlign: "center" },
  warning: { color: theme.colors.statusWarning },
}));
