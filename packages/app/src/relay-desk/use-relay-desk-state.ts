import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFetchQuery } from "@/data/query";
import { readRelayPreference, RELAY_KEY } from "./preference";

export const relayQueryKey = [RELAY_KEY] as const;
export function useRelayPreference() {
  return useFetchQuery({
    dataShape: "value",
    queryKey: relayQueryKey,
    queryFn: () => readRelayPreference(AsyncStorage),
    staleTimeMs: 60_000,
    retry: false,
  });
}

export function useRelayDeskState<T>(closed: T, readOnly = false) {
  const { data } = useRelayPreference();
  const enabled = data === true && !readOnly;
  const [state, setState] = useState<T>(closed);

  // Hide immediately and discard the selection so re-enabling starts fresh.
  useEffect(() => {
    if (!enabled) {
      setState(closed);
    }
  }, [closed, enabled]);

  return [enabled ? state : closed, setState, enabled] as const;
}
