import type { ReactNode } from "react";
import { openArchiveBin } from "@/archive-bin";
import { ArchiveAction } from "./sidebar/archive-action";
import { RelayDeskSetting } from "@/relay-desk/setting";
import { RelaySidebarButton, RelaySidebarScope } from "@/relay-desk/sidebar";
import { RelayTurnButton } from "@/relay-desk/turn-button";
import { RelayTurnScope } from "@/relay-desk/turn";
import { ClientSlotsProvider, type ClientSlots } from "./client-slots";

const contributions = {
  SidebarScope: RelaySidebarScope,
  SidebarLeading: RelaySidebarButton,
  PhoneActions: ArchiveAction,
  archive: { open: openArchiveBin, labelKey: "archiveBin.title" },
  ConversationScope: RelayTurnScope,
  ReplyActions: RelayTurnButton,
  GeneralSettings: RelayDeskSetting,
} satisfies ClientSlots;

export function WorkbenchClient({ children }: { children: ReactNode }) {
  return <ClientSlotsProvider value={contributions}>{children}</ClientSlotsProvider>;
}
