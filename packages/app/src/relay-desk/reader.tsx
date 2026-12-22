import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import Plus from "lucide-react-native/icons/plus";
import MailCheck from "lucide-react-native/icons/mail-check";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useMarkdownParserReady } from "@/components/markdown/parser-ready";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { useProviderIcon } from "@/components/provider-icons";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { ScrollView } from "@/components/ui/scroll-view";
import { useToast } from "@/contexts/toast-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { fetchAgentTimelineOnce } from "@/timeline/fetch-agent-timeline-once";
import { formatMessageTimestamp } from "@/utils/time";
import { RelayMark } from "./turn-button";
import { State } from "./list";
import { readPreview, type Conversation, type Clip } from "./model";

interface ReaderProps {
  row: Conversation;
  onOpen: (row: Conversation) => void;
  onPin: (clip: Clip) => void;
  onRemove: (key: string) => void;
  clip?: Clip;
  full: boolean;
  first: boolean;
}

type Preview = ReturnType<typeof readPreview> | "loading" | "failed";

function usePreview(row: Conversation) {
  const { agent, serverId, online, status } = row;
  const client = useHostRuntimeClient(serverId);
  const [version, reload] = useState(0);
  const [preview, setPreview] = useState<Preview>("loading");
  const active = status === "running" || status === "waiting";
  // Skip token-by-token updates while working. The selected preview refreshes on turn
  // boundaries and on request, without subscribing or clearing unread on other devices.
  const updated = active ? null : row.at.getTime();
  useEffect(() => {
    if (!client || !online) return;
    let live = true;
    setPreview("loading");
    void fetchAgentTimelineOnce(client, agent.id, {
      direction: "tail",
      projection: "projected",
      limit: 32,
    }).then(
      (page) => {
        return live && setPreview(readPreview(page.entries));
      },
      () => {
        return live && setPreview("failed");
      },
    );
    return () => {
      live = false;
    };
  }, [client, online, agent.id, status, updated, version]);
  const data = online && client && typeof preview === "object" ? preview : null;
  const refresh = useCallback(() => reload((v) => v + 1), []);
  return { data, preview, client, refresh };
}

function selectionLabel(clip: Clip | undefined, changed: boolean, full: boolean) {
  if (clip) return changed ? "relayDesk.update" : "relayDesk.remove";
  return full ? "relayDesk.limit" : "relayDesk.pin";
}

function statusLabel(connected: boolean, preview: Preview, ready: boolean) {
  if (!connected) return "workspace.terminal.hostDisconnected";
  if (preview === "failed") return "relayDesk.failed";
  if (preview === "loading" || !ready) return "common.loading";
  return "relayDesk.noReply";
}

function Notices({ row, error }: { row: Conversation; error?: string | null }) {
  const permission = row.agent.pendingPermissions[0];
  const problem = error || (row.status === "failed" ? row.agent.lastError : null);
  if (!row.online) return null;
  return (
    <>
      {permission ? (
        <Text style={styles.callout}>
          {permission.title || permission.description || permission.name}
        </Text>
      ) : null}
      {problem ? (
        <Text selectable style={styles.callout}>
          {problem}
        </Text>
      ) : null}
    </>
  );
}

function changedSinceSelection(
  clip: Clip | undefined,
  reply: Pick<Clip, "text" | "timestamp"> | null | undefined,
) {
  return Boolean(clip && reply && (clip.text !== reply.text || clip.timestamp !== reply.timestamp));
}

export function Reader({ row, onOpen, onPin, onRemove, clip, full, first }: ReaderProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const { agent, serverId, online, status } = row;
  const provider = useProviderIcon(agent.provider, serverId);
  const ready = useMarkdownParserReady();
  const { data, preview, client, refresh } = usePreview(row);
  const reply = data?.reply;
  const changed = changedSinceSelection(clip, reply);
  const open = useCallback(() => onOpen(row), [onOpen, row]);
  const mark = useCallback(() => {
    void client
      ?.clearAgentAttention(agent.id)
      .catch(() => toast.error(t("common.errors.unableToSave")));
  }, [client, agent.id, t, toast]);
  const toggle = useCallback(() => {
    if (clip && !changed) {
      onRemove(clip.key);
      return;
    }
    if (!reply) return;
    onPin({
      key: row.key,
      serverId,
      workspaceId: row.workspaceId,
      host: row.host,
      title: row.title,
      workspace: row.name,
      provider: agent.provider,
      ...reply,
    });
  }, [clip, changed, onRemove, reply, onPin, row, serverId, agent.provider]);
  const action = t(selectionLabel(clip, changed, full));
  return (
    <View style={styles.reader}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.context}>
          <View style={styles.line}>
            <DensityIcon icon={provider} color="foreground" size="md" />
            <Text numberOfLines={1} style={styles.byline}>
              {[agent.provider, agent.model].filter(Boolean).join("  ·  ")}
            </Text>
            <State row={row} />
            {online ? (
              <ToolbarButton label={t("common.actions.reload")} onPress={refresh}>
                <DensityIcon icon={RefreshCw} size="sm" color="foregroundMuted" />
              </ToolbarButton>
            ) : null}
          </View>
          <Text selectable style={styles.title}>
            {row.title}
          </Text>
          <Text style={styles.meta} selectable>
            {[row.host, row.project, row.name]
              .filter((part, i, all) => part && all.indexOf(part) === i)
              .join("  /  ")}
          </Text>
        </View>
        <Notices row={row} error={data?.error} />
        {data?.prompt ? (
          <View style={styles.prompt}>
            <Text numberOfLines={4} style={styles.question}>
              {data.prompt}
            </Text>
          </View>
        ) : null}
        {reply && ready ? (
          <View style={styles.response} testID="relay-preview">
            <Text style={styles.meta}>
              {t("relayDesk.reply")} · {formatMessageTimestamp(new Date(reply.timestamp))}
            </Text>
            <MarkdownRenderer
              text={reply.text}
              selectable
              destinations="https"
              forgeShorthand={false}
            />
          </View>
        ) : (
          <Text style={styles.meta}>{t(statusLabel(online && !!client, preview, ready))}</Text>
        )}
        {changed ? <Text style={styles.callout}>{t("relayDesk.changed")}</Text> : null}
      </ScrollView>
      {first && reply ? (
        <View style={styles.hint}>
          <RelayMark size={16} />
          <Text style={styles.byline}>{t("relayDesk.hint")}</Text>
        </View>
      ) : null}
      <View style={styles.actions}>
        {client && online && (status === "failed" || status === "attention") ? (
          <ToolbarButton label={t("sidebar.workspace.actions.markAsRead")} onPress={mark}>
            <DensityIcon icon={MailCheck} size="md" color="foregroundMuted" />
          </ToolbarButton>
        ) : null}
        <Button
          size="sm"
          testID="relay-open-chat"
          variant="outline"
          leftIcon={ArrowUpRight}
          onPress={open}
        >
          {t("relayDesk.open")}
        </Button>
        {reply ? (
          <Button
            size="sm"
            variant={clip ? "secondary" : "default"}
            disabled={full && !clip}
            leftIcon={clip ? null : Plus}
            testID="relay-pin"
            onPress={toggle}
          >
            {action}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  reader: { flex: 1, minWidth: 0 },
  scroll: { flex: 1, minHeight: 0 },
  content: { padding: theme.spacing[6], gap: theme.spacing[4] },
  line: { flexDirection: "row", gap: theme.spacing[2], alignItems: "center" },
  context: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
  },
  byline: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  callout: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingLeft: theme.spacing[3],
    borderLeftWidth: 2,
    borderColor: theme.colors.statusDotWarning,
  },
  prompt: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  question: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.55,
  },
  response: { gap: theme.spacing[2] },
  hint: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[6],
    paddingVertical: theme.spacing[3],
  },
  actions: {
    padding: theme.spacing[3],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
}));
