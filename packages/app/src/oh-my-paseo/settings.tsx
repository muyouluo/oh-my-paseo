import { type ComponentProps, useCallback } from "react";
import { AppearanceText as Text } from "@/appearance/text";
import { View, Platform } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsDetailRow } from "@/components/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { resolveAppVersion } from "@/utils/app-version";
import { openChangelog } from "@/changelog";
import { settingsStyles } from "@/styles/settings";
import { currentRevision, releasesPage } from "@/desktop/updates/oh-my-paseo";
import { forkPlatform, forkPresentation, useForkUpdates } from "@/desktop/updates/fork-install";
import { useTranslation } from "react-i18next";
import { SettingsSection as Section, SettingsCard } from "@/components/settings";
import { OhMyPaseoMark } from "@/components/icons/oh-my-paseo-mark";
import { RelayDeskSetting } from "@/relay-desk/setting";
export * from "@/components/settings";

const productMark = <OhMyPaseoMark />;

export function SettingsSection(props: ComponentProps<typeof Section>) {
  const { t } = useTranslation();
  if (props.title === t("settings.about.title")) {
    return (
      <Section {...props} leading={productMark}>
        <SettingsCard>
          <SettingsRow label={t("settings.about.appVersion")} hint={t("settings.about.thisDevice")}>
            <Text style={styles.version}>
              {resolveAppVersion()} · R{currentRevision}
            </Text>
          </SettingsRow>
          <SettingsDetailRow
            label={t("changelog.title")}
            hint={t("settings.about.whatsNewHint")}
            onPress={openChangelog}
            testID="settings-whats-new"
          />
          {Platform.OS === "web" || Platform.OS === "android" ? <ForkUpdateRow /> : null}
        </SettingsCard>
      </Section>
    );
  }
  if (props.title !== t("settings.general.title")) return <Section {...props} />;
  return (
    <Section {...props}>
      {props.children}
      <SettingsCard>
        <RelayDeskSetting />
      </SettingsCard>
    </Section>
  );
}

function ForkUpdateRow() {
  const { t } = useTranslation();
  const state = useForkUpdates();
  const { phase, check } = state;
  const view = forkPresentation(t, state);
  const manual = useCallback(() => {
    void check();
  }, [check]);
  const openReleases = useCallback(() => {
    void openExternalUrl(releasesPage);
  }, []);
  const fallback = (phase === "unavailable" || phase === "failed") && forkPlatform() !== "web";
  return (
    <View style={settingsStyles.rowBorder}>
      <SettingsRow label={view.title} hint={view.hint}>
        <View style={styles.aboutUpdateActions}>
          {fallback ? (
            <Button variant="ghost" onPress={openReleases}>
              GitHub
            </Button>
          ) : null}
          {/* Keep a check in progress from releasing on a newly offered install action. */}
          {view.available ? (
            <Button
              variant="default"
              disabled={view.disabled}
              onPress={view.onPress}
              key="fork-apply"
              testID="fork-apply"
            >
              {view.action}
            </Button>
          ) : (
            <Button
              variant="outline"
              onPress={manual}
              disabled={view.disabled || state.update?.kind === "preview"}
              key="fork-check"
              testID="fork-check"
            >
              {phase === "checking" ? view.action : t("settings.about.updates.check")}
            </Button>
          )}
        </View>
      </SettingsRow>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  aboutUpdateActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  version: { color: theme.colors.foregroundMuted, fontVariant: ["tabular-nums"] },
}));
