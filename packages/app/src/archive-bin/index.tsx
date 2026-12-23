import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import { useShallow } from "zustand/shallow";
import Archive from "lucide-react-native/icons/archive";
import ArchiveRestore from "lucide-react-native/icons/archive-restore";
import FolderMinus from "lucide-react-native/icons/folder-minus";
import { confirmDialog } from "@/utils/confirm-dialog";
import Trash from "lucide-react-native/icons/trash";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useToast } from "@/contexts/toast-api-context";
import { useFetchQueries } from "@/data/query";
import { unarchiveAgent } from "@/hooks/use-unarchive-agent";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { selectHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  useHosts,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { openArchivedAgent, type ArchivedAgent } from "@/archived-agents";
import {
  openArchivedWorkspace,
  unarchiveWorkspace,
  fromArchivedWorkspacePayload,
  latestArchiveFirst,
  type ArchivedWorkspace,
} from "@/archived-workspaces";
import { refreshArchives, useDeleteRecords } from "./delete-records";

const useBin = create(() => ({ open: false }));
export function openArchiveBin() {
  useBin.setState({ open: true });
}
function closeBin() {
  useBin.setState({ open: false });
}

export function ArchiveBinButton() {
  const { t } = useTranslation();
  return (
    <PressHighlight
      testID="sidebar-archive-bin"
      accessibilityRole="button"
      onPress={openArchiveBin}
      style={styles.button}
      highlightStyle={styles.hover}
    >
      <DensityIcon icon={Archive} size="sm" color="foregroundMuted" />
      <Text style={styles.label}>{t("archiveBin.title")}</Text>
    </PressHighlight>
  );
}

const DISPLAY_LIMIT = 200;
const snapPoints = ["74%", "92%"];

export function ArchiveBin() {
  const open = useBin((s) => s.open);
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const close = useCallback(() => {
    closeBin();
    setQuery("");
  }, []);
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("archiveBin.title"),
      search: {
        onChange: setQuery,
        resetKey: Number(open),
        placeholder: t("common.placeholders.search"),
        autoFocus: false,
      },
    }),
    [t, open],
  );
  return (
    <AdaptiveModalSheet
      visible={open}
      onClose={close}
      header={header}
      snapPoints={snapPoints}
      testID="archive-bin"
    >
      {open ? <Contents query={query} close={close} /> : null}
    </AdaptiveModalSheet>
  );
}

function useArchiveHosts() {
  const configured = useHosts();
  const ids = useSessionStore(
    useShallow((state) =>
      configured
        .map(({ serverId }) => serverId)
        .filter((id) => selectHostFeature(state, id, "workspaceArchiveList")),
    ),
  );
  const statuses = useHostRuntimeConnectionStatuses(ids);
  return useMemo(
    () =>
      ids.flatMap((serverId) => {
        const client = getHostRuntimeStore().getClient(serverId);
        return client && statuses.get(serverId) === "online" ? [{ serverId, client }] : [];
      }),
    [ids, statuses],
  );
}

// The bin also manages deleted records and worktrees. Refetch their current
// revision after each mutation, even for archives outside the synced head.
function useArchivedWorkspaces(hosts: ReturnType<typeof useArchiveHosts>, term: string) {
  const results = useFetchQueries(
    hosts.map(({ client, serverId }) => ({
      queryKey: ["archiveBin", serverId, "workspaces", term],
      queryFn: async () => {
        const page = await client.listArchivedWorkspaces({
          limit: DISPLAY_LIMIT,
          includeBackground: true,
          ...(term ? { query: term } : {}),
        });
        return {
          workspaces: page.workspaces.map((row) => fromArchivedWorkspacePayload(serverId, row)),
          hasMore: page.hasMore,
        };
      },
      dataShape: "list" as const,
      staleTimeMs: 0,
    })),
  );
  const rows = results.flatMap((result) => result.data?.workspaces ?? []).sort(latestArchiveFirst);
  return {
    workspaces: rows.slice(0, DISPLAY_LIMIT),
    hasMore: rows.length > DISPLAY_LIMIT || results.some((result) => result.data?.hasMore),
    pending: results.some((result) => result.isLoading),
    error: results.find((result) => result.error)?.error,
  };
}

// A workspace archive owns its conversations until it is restored. List only
// individually archived conversations from workspaces still in the directory.
function useChats(hosts: ReturnType<typeof useArchiveHosts>, term: string) {
  const directories = useSessionStore(
    useShallow((state) => hosts.map(({ serverId }) => state.sessions[serverId]?.workspaces)),
  );
  const results = useFetchQueries(
    hosts.map(({ client, serverId }) => ({
      queryKey: ["archiveBin", serverId, "chats", term],
      queryFn: async () => {
        const rows: ArchivedAgent[] = [];
        let cursor: string | undefined;
        do {
          const page = await client.fetchAgentHistory({
            filter: { archivedOnly: true, excludeSubagents: true },
            sort: [{ key: "archived_at", direction: "desc" }],
            ...(term ? { search: term } : {}),
            page: { limit: 100, cursor },
          });
          for (const { agent } of page.entries) {
            if (agent.workspaceId && agent.archivedAt)
              rows.push({
                kind: "archived-agent",
                serverId,
                workspaceId: agent.workspaceId,
                id: agent.id,
                title: agent.title ?? null,
                provider: agent.provider,
                archivedAt: new Date(agent.archivedAt),
              });
          }
          cursor = page.pageInfo.hasMore ? (page.pageInfo.nextCursor ?? undefined) : undefined;
        } while (cursor);
        return rows;
      },
      dataShape: "list" as const,
      staleTimeMs: 0,
    })),
  );
  const rows = results
    .flatMap((result, i) =>
      (result.data ?? []).flatMap((agent) => {
        const workspace = directories[i]?.get(agent.workspaceId);
        return workspace ? [{ ...agent, workspaceName: workspace.name }] : [];
      }),
    )
    .sort((a, b) => b.archivedAt.getTime() - a.archivedAt.getTime());
  return {
    rows: rows.slice(0, DISPLAY_LIMIT),
    hasMore: rows.length > DISPLAY_LIMIT,
    pending: results.some((r) => r.isLoading),
    error: results.find((r) => r.error)?.error,
    offline: !hosts.length,
  };
}

function Contents({ query, close }: { query: string; close: () => void }) {
  const { t } = useTranslation();
  const [workspaces, setWorkspaces] = useState(false);
  const online = useArchiveHosts();
  const term = useDebouncedValue(query.trim(), 200);
  const chats = useChats(online, term);
  const archived = useArchivedWorkspaces(online, term);
  const hosts = useHosts();
  const hostLabel = (id: string) =>
    hosts.length > 1 ? (hosts.find((h) => h.serverId === id)?.label ?? id) : undefined;
  const showChats = useCallback(() => setWorkspaces(false), []);
  const showWorkspaces = useCallback(() => setWorkspaces(true), []);
  const pending = term !== query.trim() || (workspaces ? archived.pending : chats.pending);
  const error = workspaces ? archived.error : chats.error;
  const cut = workspaces ? archived.hasMore : chats.hasMore;
  const count = workspaces ? archived.workspaces.length : chats.rows.length;
  return (
    <View style={styles.list}>
      <View style={styles.tabs} accessibilityRole="tablist">
        <PressHighlight
          testID="archive-chats"
          accessibilityRole="tab"
          aria-selected={!workspaces}
          onPress={showChats}
          style={[styles.tab, !workspaces && styles.selected]}
          highlightStyle={styles.hover}
        >
          <Text style={styles.title}>
            {t("workbenchIcons.history")} · {chats.rows.length}
            {chats.hasMore ? "+" : ""}
          </Text>
        </PressHighlight>
        <PressHighlight
          testID="archive-workspaces"
          accessibilityRole="tab"
          aria-selected={workspaces}
          onPress={showWorkspaces}
          style={[styles.tab, workspaces && styles.selected]}
          highlightStyle={styles.hover}
        >
          <Text style={styles.title}>
            {t("shell.commandCenter.archivedWorkspaces")} · {archived.workspaces.length}
            {archived.hasMore ? "+" : ""}
          </Text>
        </PressHighlight>
      </View>
      {chats.offline || error ? (
        <Text style={styles.note}>
          {chats.offline
            ? t("sidebar.workspace.toasts.hostDisconnected")
            : t("archivedAgents.loadFailed", { message: String(error) })}
        </Text>
      ) : null}
      {pending ? <Text style={styles.note}>{t("common.loading")}</Text> : null}
      {!pending && !count && !error && !chats.offline ? (
        <Text style={styles.note}>{t("common.empty.noResults")}</Text>
      ) : null}
      {cut ? (
        <Text style={styles.note}>{t("shell.commandCenter.archivedCut", { count })}</Text>
      ) : null}
      {workspaces
        ? archived.workspaces.map((workspace) => (
            <RecordRow
              key={workspace.key}
              item={workspace}
              host={hostLabel(workspace.serverId)}
              close={close}
            />
          ))
        : chats.rows.map((chat) => (
            <RecordRow
              key={chat.serverId + ":" + chat.id}
              item={chat}
              host={hostLabel(chat.serverId)}
              close={close}
            />
          ))}
    </View>
  );
}

type Entry = ArchivedWorkspace | (ArchivedAgent & { workspaceName: string });
function RecordRow({ item, host, close }: { item: Entry; host?: string; close: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const remove = useDeleteRecords();
  const { serverId, workspaceId } = item;
  const chat = "id" in item;
  const name = chat ? item.title || t("agentList.fallbackTitle") : item.name;
  const subtitle = [
    host,
    chat ? item.workspaceName : item.projectName,
    chat ? item.provider : item.branch,
    item.archivedAt.toLocaleDateString(),
  ]
    .filter(Boolean)
    .join(" · ");
  const open = useCallback(() => {
    close();
    if ("id" in item) openArchivedAgent(item);
    else openArchivedWorkspace(item);
  }, [item, close]);
  const restore = useCallback(async () => {
    setSaving(true);
    try {
      if ("id" in item) {
        const client = getHostRuntimeStore().getClient(serverId);
        if (!client || !(await unarchiveAgent({ serverId, agentId: item.id })))
          throw Error(t("sidebar.workspace.toasts.hostDisconnected"));
        close();
        openArchivedAgent(item);
      } else await unarchiveWorkspace(item);
      refreshArchives(serverId);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSaving(false);
    }
  }, [item, serverId, t, toast, close]);
  const cleanWorktree = useCallback(async () => {
    if ("id" in item || !item.managedWorktreePath) return;
    setSaving(true);
    try {
      const label = t("archiveBin.clean");
      if (
        !(await confirmDialog({
          title: label,
          message: t("archiveBin.cleanPrompt", { path: item.managedWorktreePath }),
          confirmLabel: label,
          cancelLabel: t("common.actions.cancel"),
          destructive: true,
        }))
      )
        return;
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) {
        toast.error(t("sidebar.workspace.toasts.hostDisconnected"));
        return;
      }
      const { removed } = await client.cleanArchivedWorktree(
        workspaceId,
        item.archivedAt.toISOString(),
      );
      if (removed) toast.show(t("archiveBin.cleaned"));
      else toast.error(t("archiveBin.cleanBlocked"));
      refreshArchives(serverId);
    } catch {
      toast.error(t("archiveBin.cleanBlocked"));
    } finally {
      setSaving(false);
    }
  }, [item, serverId, workspaceId, t, toast]);
  const deleteEntry = useCallback(async () => {
    setSaving(true);
    try {
      await remove({
        serverId,
        workspaceId,
        title: name,
        target: "id" in item ? { kind: "chat", agentId: item.id } : { kind: "workspace" },
      });
    } finally {
      setSaving(false);
    }
  }, [item, serverId, workspaceId, name, remove]);
  const key = chat ? item.id : workspaceId;
  return (
    <View style={styles.row} testID={"archive-item-" + key}>
      <PressHighlight
        disabled={saving}
        onPress={open}
        accessibilityRole="button"
        style={styles.entry}
        highlightStyle={styles.hover}
      >
        <Text style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.label} numberOfLines={1}>
          {subtitle}
        </Text>
      </PressHighlight>
      <PressHighlight
        testID={"archive-restore-" + key}
        onPress={restore}
        disabled={saving}
        accessibilityLabel={t("sidebar.archived.unarchive") + " · " + name}
        accessibilityRole="button"
        style={styles.action}
        highlightStyle={styles.hover}
      >
        <DensityIcon icon={ArchiveRestore} size="sm" color="foreground" />
      </PressHighlight>
      {!chat && item.managedWorktreePath ? (
        <PressHighlight
          testID={"archive-clean-" + key}
          onPress={cleanWorktree}
          disabled={saving}
          accessibilityLabel={t("archiveBin.clean") + " · " + name}
          accessibilityRole="button"
          style={styles.action}
          highlightStyle={styles.hover}
        >
          <DensityIcon icon={FolderMinus} size="sm" color="foreground" />
        </PressHighlight>
      ) : null}
      <PressHighlight
        testID={"archive-delete-" + key}
        onPress={deleteEntry}
        disabled={saving}
        accessibilityLabel={
          t(chat ? "archiveBin.deleteChat" : "archiveBin.deleteWorkspace") + " · " + name
        }
        accessibilityRole="button"
        style={styles.action}
        highlightStyle={styles.hover}
      >
        <DensityIcon icon={Trash} size="sm" color="destructive" />
      </PressHighlight>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    minHeight: 34,
    borderRadius: 6,
  },
  list: { gap: theme.spacing[1], padding: theme.spacing[3] },
  tabs: { flexDirection: "row", gap: theme.spacing[1], paddingBottom: theme.spacing[2] },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 42,
    borderRadius: 8,
    paddingHorizontal: theme.spacing[1],
  },
  selected: { backgroundColor: theme.colors.interactionHighlight },
  hover: { backgroundColor: theme.colors.interactionHighlight },
  row: { flexDirection: "row", alignItems: "center" },
  entry: { flex: 1, gap: theme.spacing[1], padding: theme.spacing[2], borderRadius: 8 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  note: {
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    paddingVertical: theme.spacing[4],
  },
  action: {
    height: 44,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
}));
