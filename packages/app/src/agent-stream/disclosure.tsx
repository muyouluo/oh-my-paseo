import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { ChatDisplay } from "@/hooks/use-settings";
import type { DisclosureTriggerEdge, StreamViewportHandle } from "./strategy";

interface TranscriptDisplay {
  display: ChatDisplay;
  next: ChatDisplay;
  toggle: () => void;
}
const TranscriptContext = createContext<TranscriptDisplay | null>(null);

// The workspace frame is keyed by server and workspace. A temporary detail change
// affects only its visible transcripts, never another device or the saved default.
export function WorkspaceTranscriptProvider({
  preference,
  children,
}: {
  preference: ChatDisplay;
  children: ReactNode;
}) {
  const [alternateFor, setAlternateFor] = useState<ChatDisplay | null>(null);
  if (alternateFor && alternateFor !== preference) setAlternateFor(null);
  const value = useMemo<TranscriptDisplay>(() => {
    const alternate = preference === "collapseTurns" ? "full" : "collapseTurns";
    const changed = alternateFor === preference;
    return {
      display: changed ? alternate : preference,
      next: changed ? preference : alternate,
      toggle: () => setAlternateFor((previous) => (previous === preference ? null : preference)),
    };
  }, [alternateFor, preference]);
  return <TranscriptContext.Provider value={value}>{children}</TranscriptContext.Provider>;
}
export function useWorkspaceTranscript() {
  return useContext(TranscriptContext);
}

/**
 * Runs a disclosure's state change. Inside a timeline row, the trigger keeps its screen
 * position through the change; elsewhere `apply` runs as is. A trigger below the content it
 * opens passes `triggerEdge: "bottom"`.
 */
export type DisclosureHold = (
  apply: () => void,
  options?: { triggerEdge?: DisclosureTriggerEdge },
) => void;

const applyInPlace: DisclosureHold = (apply) => apply();

const DisclosureHoldContext = createContext<DisclosureHold>(applyInPlace);

export function DisclosureRow({
  rowId,
  viewportRef,
  children,
}: {
  rowId: string;
  viewportRef: RefObject<StreamViewportHandle | null>;
  children: ReactNode;
}) {
  const hold = useMemo<DisclosureHold>(
    () => (apply, options) => {
      const viewport = viewportRef.current;
      if (viewport) {
        viewport.holdRow(rowId, apply, options?.triggerEdge ?? "top");
      } else {
        apply();
      }
    },
    [rowId, viewportRef],
  );
  return <DisclosureHoldContext.Provider value={hold}>{children}</DisclosureHoldContext.Provider>;
}

/** Call with the toggle's state change: `hold(() => setExpanded(!expanded))`. */
export function useDisclosureHold(): DisclosureHold {
  return useContext(DisclosureHoldContext);
}
