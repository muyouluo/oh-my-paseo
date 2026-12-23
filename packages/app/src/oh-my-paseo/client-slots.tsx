import { createContext, useContext, type ComponentType, type ReactNode } from "react";

// Client-wide contributions do not belong to any one daemon's plugin registry.
// Keep this module dependency-free: message rows must not import the workbench.
interface Scope {
  children: ReactNode;
}
type SidebarScopeProps = Scope & { onNavigate: () => void };
type ConversationProps = Scope & { serverId: string; agentId: string; readOnly: boolean };
interface ReplyProps {
  getContent?: () => string;
  time?: Date;
}

export interface ClientSlots {
  SidebarScope: ComponentType<SidebarScopeProps>;
  SidebarLeading: ComponentType;
  archive: { open: () => void; labelKey: string };
  PhoneActions: ComponentType<{ glyphSize: number }>;
  GeneralSettings: ComponentType;
  ConversationScope: ComponentType<ConversationProps>;
  ReplyActions: ComponentType<ReplyProps>;
}

const slots = createContext<ClientSlots | null>(null);
export const ClientSlotsProvider = slots.Provider;

export function SidebarScope(props: SidebarScopeProps) {
  const Component = useContext(slots)?.SidebarScope;
  return Component ? <Component {...props} /> : props.children;
}

export function useArchiveAction() {
  return useContext(slots)?.archive;
}

export function SidebarLeading() {
  const Component = useContext(slots)?.SidebarLeading;
  return Component ? <Component /> : null;
}

export function PhoneActions(props: { glyphSize: number }) {
  const Component = useContext(slots)?.PhoneActions;
  return Component ? <Component {...props} /> : null;
}

export function GeneralSettings() {
  const Component = useContext(slots)?.GeneralSettings;
  return Component ? <Component /> : null;
}

export function ConversationScope(props: ConversationProps) {
  const Component = useContext(slots)?.ConversationScope;
  return Component ? <Component {...props} /> : props.children;
}

export function ReplyActions(props: ReplyProps) {
  const Component = useContext(slots)?.ReplyActions;
  return Component ? <Component {...props} /> : null;
}
