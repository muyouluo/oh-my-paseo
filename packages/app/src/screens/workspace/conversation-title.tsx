import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import FilePenLine from "lucide-react-native/icons/file-pen-line";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import { useSessionStore } from "@/stores/session-store";
import { ChatGlyph } from "@/workbench-icons/identity";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { resolveAgentLabel } from "@/panels/tab-labels";
import type { WorkspaceDesktopTabRowItem as Item } from "./workspace-desktop-tabs-row";
interface Props {
  items: Item[];
  serverId: string;
  workspaceId: string;
  onSelect: (tabId: string) => void;
}
function useChatLabel(item: Item | undefined, serverId: string, workspaceId: string) {
  const { t } = useTranslation();
  const target = item?.tab.target;
  const id = target?.kind === "agent" ? target.agentId : null;
  const agent = useSessionStore((state) =>
    id
      ? (state.sessions[serverId]?.agents.get(id) ?? state.sessions[serverId]?.agentDetails.get(id))
      : null,
  );
  const title =
    resolveAgentLabel(agent?.title) ??
    t(id ? "workspace.tabs.fallback.agent" : "panels.draft.newAgent");
  const provider = agent?.provider ?? "";
  const glyph = useMemo(
    () =>
      id ? (
        <ChatGlyph serverId={serverId} workspaceId={workspaceId} agentId={id} provider={provider} />
      ) : (
        <DensityIcon icon={FilePenLine} size="sm" color="foregroundMuted" />
      ),
    [serverId, workspaceId, id, provider],
  );
  return { glyph, title, model: [provider, agent?.model].filter(Boolean).join(" · ") };
}
function Entry({ item, serverId, workspaceId, onSelect }: Omit<Props, "items"> & { item: Item }) {
  const { glyph, title } = useChatLabel(item, serverId, workspaceId);
  const select = useCallback(() => onSelect(item.tab.tabId), [onSelect, item.tab.tabId]);
  return (
    <DropdownMenuItem
      testID={"conversation-switch-" + item.tab.tabId}
      leading={glyph}
      selected={item.isActive}
      onSelect={select}
    >
      {title}
    </DropdownMenuItem>
  );
}
export function ConversationTitle({
  items,
  serverId,
  workspaceId,
  onSelect,
  withTools,
}: Props & { withTools: boolean }) {
  const { t } = useTranslation();
  const current = items.find((i) => i.isActive);
  const { glyph, title, model } = useChatLabel(current, serverId, workspaceId);
  const label = current ? title : t("workbenchIcons.switch");
  if (!items.length) return null;
  return (
    <View style={[styles.slot, withTools && styles.shared, !current && styles.minimal]}>
      <DropdownMenu compactMode="sheet">
        <Tooltip delayDuration={450}>
          <TooltipTrigger asChild>
            <View
              style={styles.anchor}
              testID={current ? "current-conversation-" + current.tab.tabId : undefined}
            >
              <DropdownMenuTrigger
                testID="workspace-current-conversation"
                accessibilityRole="button"
                accessibilityLabel={label}
                style={styles.trigger}
              >
                {current ? (
                  glyph
                ) : (
                  <DensityIcon icon={MessagesSquare} size="sm" color="foregroundMuted" />
                )}
                {current ? (
                  <Text numberOfLines={1} style={styles.label}>
                    {title}
                  </Text>
                ) : null}
              </DropdownMenuTrigger>
            </View>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start">
            <Text style={styles.detail}>{model && current ? title + "\n" + model : label}</Text>
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          width={304}
          align="start"
          sheetTitle={t("workbenchIcons.switch")}
          testID="conversation-switcher"
        >
          {items.map((item) => (
            <Entry
              key={item.tab.tabId}
              item={item}
              serverId={serverId}
              workspaceId={workspaceId}
              onSelect={onSelect}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  slot: {
    minWidth: 0,
    flex: 1,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
    marginLeft: theme.spacing[1],
    paddingLeft: theme.spacing[2],
  },
  shared: { flexGrow: 0, flexBasis: "38%" },
  minimal: { flexBasis: 42 },
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  trigger: {
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    height: 26,
    paddingHorizontal: theme.spacing[1],
    gap: theme.spacing[2],
  },
  label: { fontSize: theme.fontSize.base, color: theme.colors.foreground, flexShrink: 1 },
  detail: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
