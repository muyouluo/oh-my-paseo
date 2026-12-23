import { useEffect, useState } from "react";
import { useAppSettings } from "@/hooks/use-settings";

export function useRelayDeskState<T>(closed: T, readOnly = false) {
  const { settings } = useAppSettings();
  const enabled = settings.relayDeskEnabled && !readOnly;
  const [state, setState] = useState<T>(closed);

  // Hide immediately and discard the selection so re-enabling starts fresh.
  useEffect(() => {
    if (!enabled) {
      setState(closed);
    }
  }, [closed, enabled]);

  return [enabled ? state : closed, setState, enabled] as const;
}
