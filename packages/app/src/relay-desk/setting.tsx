import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

export function RelayDeskSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const handleChange = useCallback(
    (enabled: boolean) => {
      void updateSettings({ relayDeskEnabled: enabled });
    },
    [updateSettings],
  );

  return (
    <SettingsSwitch
      label={t("relayDesk.title")}
      hint={t("relayDesk.hint")}
      value={settings.relayDeskEnabled}
      onValueChange={handleChange}
      testID="settings-relay-desk-row"
    />
  );
}
