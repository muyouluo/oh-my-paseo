import { createContext, useCallback, useContext, type ReactNode } from "react";
import { RelayDesk, RelayDeskButton } from "./index";
import { useRelayDeskState } from "./use-relay-desk-state";

const openDesk = createContext<(() => void) | null>(null);

// The modal must outlive the leading row and stay outside the retained phone panel.
export function RelaySidebarScope({
  children,
  onNavigate,
}: {
  children: ReactNode;
  onNavigate?: () => void;
}) {
  const [open, setOpen, enabled] = useRelayDeskState(false);
  const show = useCallback(() => setOpen(true), [setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const navigate = useCallback(() => {
    close();
    onNavigate?.();
  }, [close, onNavigate]);
  return (
    <openDesk.Provider value={enabled ? show : null}>
      {children}
      {open ? <RelayDesk onClose={close} onNavigate={navigate} /> : null}
    </openDesk.Provider>
  );
}

export function RelaySidebarButton() {
  const show = useContext(openDesk);
  return show ? <RelayDeskButton onPress={show} /> : null;
}
