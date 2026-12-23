import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import { useStoreWithEqualityFn } from "zustand/traditional";
import {
  areSidebarWorkspaceSessionsEqual,
  selectSidebarWorkspaceSessions,
} from "@/hooks/sidebar-workspaces-view-model";
import { RelayMark } from "./turn-button";
import Plus from "lucide-react-native/icons/plus";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import CircleDot from "lucide-react-native/icons/circle-dot";
import Radio from "lucide-react-native/icons/radio";
import { AdaptiveModalSheet, FULL_SHEET_SNAP_POINTS } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useToast } from "@/contexts/toast-context";
import { useAllDirectoryDemand } from "@/hooks/use-directory-demand";
import {
  getHostRuntimeStore,
  useHosts,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { ConversationList, type Filter, isActive, needsReview, hostSummary } from "./list";
import {
  buildDesk,
  handoffText,
  matches,
  type Clip,
  type Conversation,
  type Destination,
  type Intent,
} from "./model";
import { Reader } from "./reader";
import { SourceNumber, Studio } from "./studio";

export function RelayDeskButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const [hover, setHover] = useState(false);
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const sessions = useStoreWithEqualityFn(
    useSessionStore,
    (state) => selectSidebarWorkspaceSessions(state.sessions, serverIds),
    areSidebarWorkspaceSessionsEqual,
  );
  const counts = useMemo(() => {
    let pending = 0;
    let running = 0;
    for (const session of sessions) {
      if (statuses.get(session.serverId) !== "online") continue;
      for (const [id, item] of session.workspaceAgentActivity) {
        const workspace = session.workspaces.get(id);
        if (!workspace || workspace.background || workspace.archivingAt) continue;
        // The sidebar tracks one priority state per workspace. Leave individual
        // conversation counts to the desk while it has directory demand.
        if (
          item.status === "attention" ||
          item.status === "needs_input" ||
          item.status === "failed"
        )
          pending++;
        if (item.status === "running" || item.status === "waiting") running++;
      }
    }
    return { pending, running };
  }, [sessions, statuses]);
  const enter = useCallback(() => setHover(true), []);
  const leave = useCallback(() => setHover(false), []);
  return (
    <View onPointerEnter={enter} onPointerLeave={leave}>
      <PressHighlight
        testID="relay-desk-open"
        accessibilityRole="button"
        onPress={onPress}
        style={[styles.entry, hover && styles.highlight]}
        highlightStyle={styles.highlight}
      >
        <RelayMark />
        <Text numberOfLines={1} style={styles.title}>
          {t("relayDesk.title")}
        </Text>
        {counts.running > 0 ? (
          <>
            <DensityIcon icon={Radio} color="statusDotRunning" size="sm" />
            <Text style={styles.count}>{counts.running}</Text>
          </>
        ) : null}
        {counts.pending > 0 ? (
          <>
            <DensityIcon icon={CircleDot} color="statusDotWarning" size="sm" />
            <Text style={styles.count}>{counts.pending}</Text>
          </>
        ) : null}
        {!counts.running && !counts.pending ? (
          <DensityIcon icon={ArrowRight} color="foregroundMuted" size="sm" />
        ) : null}
      </PressHighlight>
    </View>
  );
}

function useDesk() {
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((h) => h.serverId), [hosts]);
  useAllDirectoryDemand({ serverIds, enabled: true });
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const agents = useSessionStore(useShallow((s) => serverIds.map((id) => s.sessions[id]?.agents)));
  const workspaces = useSessionStore(
    useShallow((s) => serverIds.map((id) => s.sessions[id]?.workspaces)),
  );
  const loading = useSessionStore((s) =>
    serverIds.some(
      (id) =>
        statuses.get(id) === "online" &&
        (!s.sessions[id]?.hasHydratedAgents || !s.sessions[id]?.hasHydratedWorkspaces),
    ),
  );
  return useMemo(() => {
    const online = hosts.filter((h) => statuses.get(h.serverId) === "online").length;
    const data = buildDesk(
      hosts.flatMap((h, i) => {
        const a = agents[i],
          w = workspaces[i];
        return a && w
          ? [
              {
                serverId: h.serverId,
                label: h.label,
                online: statuses.get(h.serverId) === "online",
                agents: a,
                workspaces: w,
              },
            ]
          : [];
      }),
    );
    const hostRows = hostSummary(hosts, statuses, data.conversations);
    return { ...data, online, total: hosts.length, loading, hostRows };
  }, [hosts, statuses, agents, workspaces, loading]);
}

interface DeskProps {
  initial?: Clip;
  onClose: () => void;
  onNavigate: () => void;
}

export function RelayDesk({ initial, onClose, onNavigate }: DeskProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const toast = useToast();
  const { conversations, destinations, online, total, loading, hostRows } = useDesk();
  const [hostId, setHostId] = useState<string | null>(null);
  const currentHost =
    hostRows.length > 1 && hostRows.some((h) => h.serverId === hostId) ? hostId : null;
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selection, select] = useState<string | null>(null);
  const [clips, setClips] = useState<Clip[]>(() => (initial ? [initial] : []));
  const [compare, setCompare] = useState(Boolean(initial));
  const filtered = useMemo(
    () =>
      conversations.filter(
        (c) =>
          (!currentHost || currentHost === c.serverId) &&
          matches(query, [
            c.title,
            c.host,
            c.project,
            c.name,
            c.agent.provider,
            c.agent.model,
            c.directory,
          ]),
      ),
    [conversations, currentHost, query],
  );
  const review = filtered.filter(needsReview);
  const active = filtered.filter(isActive);
  const rows = { review, active, all: filtered }[filter];
  const selected = rows.find((row) => row.key === selection) ?? (compact ? undefined : rows[0]);
  // A new notification can move a row to the front while its predecessor is being read.
  if (selected && selected.key !== selection) select(selected.key);
  const remove = useCallback((key: string) => {
    setClips((prev) => prev.filter((item) => item.key !== key));
  }, []);
  const pin = useCallback(
    (clip: Clip) => {
      setClips((prev) =>
        prev.some((c) => c.key === clip.key)
          ? prev.map((c) => (c.key === clip.key ? clip : c))
          : [...prev, clip],
      );
      if (compact) select(null);
    },
    [compact],
  );
  const open = useCallback(
    ({ serverId, workspaceId, agent }: Conversation) => {
      useWorkspaceLayoutStore.getState().unhideAgent(`${serverId}:${workspaceId}`, agent.id);
      onNavigate();
      navigateToWorkspace({ serverId, workspaceId, target: { kind: "agent", agentId: agent.id } });
    },
    [onNavigate],
  );
  const draft = useCallback(
    (target: Destination, intent: Intent) => {
      const { serverId, workspaceId } = target;
      const workspace = useSessionStore.getState().sessions[serverId]?.workspaces.get(workspaceId);
      if (
        !workspace ||
        workspace.archivingAt ||
        workspace.background ||
        workspace.workspaceDirectory !== target.directory ||
        getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus !== "online"
      ) {
        toast.error(t("relayDesk.unavailable"));
        return;
      }
      const draftId = generateDraftId();
      const draftKey = buildDraftStoreKey({ serverId, agentId: draftId, draftId });
      useDraftStore.getState().replaceDraftText({
        draftKey,
        text: handoffText(t(`relayDesk.instructions.${intent}`), clips),
      });
      onNavigate();
      navigateToWorkspace({ serverId, workspaceId, target: { kind: "draft", draftId } });
    },
    [clips, onNavigate, t, toast],
  );
  const studio = compare && clips.length > 0;
  const back = useCallback(() => {
    if (compare) setCompare(false);
    else select(null);
  }, [compare]);
  const startCompare = useCallback(() => setCompare(true), []);
  const removeSource = useCallback(
    (key: string) => {
      remove(key);
      if (clips.length === 1) setCompare(false);
    },
    [clips.length, remove],
  );
  const reveal = useCallback((key: string) => {
    setFilter("all");
    setQuery("");
    setHostId(null);
    select(key);
  }, []);
  const add = useCallback(() => {
    select(null);
    setQuery("");
    setHostId(null);
    setFilter("all");
    setCompare(false);
  }, []);
  const hasBack = studio || Boolean(compact && selected);
  const header = useMemo(
    () => ({
      title: studio ? t("relayDesk.compare") : t("relayDesk.title"),
      leading: hasBack ? undefined : <RelayMark />,
      back: hasBack ? { onPress: back, accessibilityLabel: t("common.back") } : undefined,
      actions:
        studio && clips.length < 4 ? (
          <Button size="sm" variant="ghost" testID="relay-add" leftIcon={Plus} onPress={add}>
            {t("relayDesk.add")}
          </Button>
        ) : (
          <Text style={styles.muted}>
            {online}/{total} {t("common.connectionStatus.online")}
          </Text>
        ),
    }),
    [studio, hasBack, back, online, total, t, add, clips.length],
  );
  return (
    <AdaptiveModalSheet
      visible
      testID="relay-desk"
      header={header}
      onClose={onClose}
      desktopMaxWidth={1100}
      desktopHeight="85%"
      snapPoints={FULL_SHEET_SNAP_POINTS}
      scrollable={false}
      contentStyle={styles.body}
    >
      {studio ? (
        <Studio clips={clips} destinations={destinations} onRemove={removeSource} onDraft={draft} />
      ) : (
        <>
          <View style={styles.split}>
            {compact && selected ? null : (
              <ConversationList
                rows={rows}
                hostRows={hostRows}
                hostId={currentHost}
                onHost={setHostId}
                selected={selected?.key}
                select={select}
                loading={loading}
                query={query}
                onQuery={setQuery}
                filter={filter}
                onFilter={setFilter}
                review={review.length}
                active={active.length}
                clips={clips}
              />
            )}
            {selected ? (
              <Reader
                key={selected.key}
                row={selected}
                onOpen={open}
                onPin={pin}
                onRemove={remove}
                clip={clips.find((c) => c.key === selected.key)}
                full={clips.length >= 4}
                first={clips.length === 0}
              />
            ) : null}
          </View>
          {clips.length ? (
            <View style={styles.tray}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.sources}
                contentContainerStyle={styles.sourceList}
              >
                {clips.map((clip, i) => (
                  <TraySource key={clip.key} clip={clip} index={i} reveal={reveal} />
                ))}
              </ScrollView>
              <Button
                variant="default"
                testID="relay-compare"
                onPress={startCompare}
                leftIcon={ArrowRight}
              >
                {t("relayDesk.compare")} · {clips.length}
              </Button>
            </View>
          ) : null}
        </>
      )}
    </AdaptiveModalSheet>
  );
}

function TraySource({
  clip,
  index,
  reveal,
}: {
  clip: Clip;
  index: number;
  reveal: (key: string) => void;
}) {
  const show = useCallback(() => reveal(clip.key), [clip.key, reveal]);
  return (
    <PressHighlight
      accessibilityRole="button"
      testID={`relay-tray-${index + 1}`}
      style={styles.source}
      highlightStyle={styles.highlight}
      onPress={show}
    >
      <SourceNumber index={index} />
      <Text style={styles.sourceLabel} numberOfLines={1}>
        {clip.title}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { padding: 0, gap: 0, flex: 1, minHeight: 0 },
  split: { flex: 1, minHeight: 0, flexDirection: "row" },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    minHeight: 40,
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  highlight: { backgroundColor: theme.colors.interactionHighlight },
  title: {
    flex: 1,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  count: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    fontVariant: ["tabular-nums"],
  },
  muted: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  tray: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  sources: { flex: 1, minWidth: 0 },
  sourceList: { gap: theme.spacing[2], alignItems: "center" },
  source: {
    flexDirection: "row",
    gap: theme.spacing[2],
    alignItems: "center",
    paddingVertical: theme.spacing[1.5],
    paddingStart: theme.spacing[1.5],
    paddingEnd: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
  },
  sourceLabel: { maxWidth: 148, fontSize: theme.fontSize.sm, color: theme.colors.foreground },
}));
