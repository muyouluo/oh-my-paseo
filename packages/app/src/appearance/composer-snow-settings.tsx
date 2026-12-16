import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useSystemReducedMotion } from "@/components/indicator-motion";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useAppSettings } from "@/hooks/use-settings";
import { useComposerTheme } from "./composer-theme";

export function ComposerSnowSettings() {
  const { t } = useTranslation();
  const composer = useComposerTheme();
  const { settings, updateSettings } = useAppSettings();
  const reduced = useSystemReducedMotion();
  const toggle = useCallback(
    (composerSnow: boolean) => void updateSettings({ composerSnow }),
    [updateSettings],
  );
  const toggleMotion = useCallback(
    (composerSnowWhenReduced: boolean) => void updateSettings({ composerSnowWhenReduced }),
    [updateSettings],
  );
  if (!composer) return null;
  const decorationLabel = t("settings.appearance.theme.composerSnow");
  const animationLabel = t("settings.appearance.theme.composerSnowWhenReduced");
  return (
    <>
      <SettingsRow label={decorationLabel}>
        <Switch
          value={settings.composerSnow}
          onValueChange={toggle}
          accessibilityLabel={decorationLabel}
          testID="composer-snow-toggle"
        />
      </SettingsRow>
      {settings.composerSnow && (reduced || settings.composerSnowWhenReduced) ? (
        <SettingsRow label={animationLabel}>
          <Switch
            value={settings.composerSnowWhenReduced}
            onValueChange={toggleMotion}
            accessibilityLabel={animationLabel}
            testID="composer-snow-motion-toggle"
          />
        </SettingsRow>
      ) : null}
    </>
  );
}
