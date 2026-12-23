import { useTranslation } from "react-i18next";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SettingsSwitch } from "@/components/settings";
import { useToast } from "@/contexts/toast-context";
import { RELAY_KEY } from "./preference";
import { relayQueryKey, useRelayPreference } from "./use-relay-desk-state";

export function RelayDeskSetting() {
  const { t } = useTranslation();
  const toast = useToast();
  const query = useQueryClient();
  const preference = useRelayPreference();
  const save = useMutation({
    mutationFn: (enabled: boolean) => AsyncStorage.setItem(RELAY_KEY, String(enabled)),
    onSuccess: (_, enabled) => {
      query.setQueryData(relayQueryKey, enabled);
    },
    onError: () => toast.error(t("relayDesk.saveFailed")),
  });
  return (
    <SettingsSwitch
      label={t("relayDesk.title")}
      hint={preference.isError ? t("relayDesk.saveFailed") : t("relayDesk.hint")}
      value={preference.data === true}
      disabled={preference.isPending || save.isPending}
      onValueChange={save.mutate}
      testID="settings-relay-desk-row"
    />
  );
}
