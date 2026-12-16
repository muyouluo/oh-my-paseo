import { router } from "expo-router";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { ComposerSnowSettings } from "@/appearance/composer-snow-settings";
import { useThemeOptions } from "@/appearance/theme-options";
import { ThemeTiles } from "@/appearance/theme-picker";
import { usePluginExecutionDecision } from "@/plugins/execution-approval";
import { usePluginEvaluationError } from "@/plugins/registry";
import { buildPluginPageRoute } from "./routes";
import { SettingsCard } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { fetchCuratedCatalog, type parseCuratedCatalog } from "./curated";
import type { InstallTarget } from "./install-sheet";
import { PluginRowsSkeleton } from "./skeletons";

type Item = ReturnType<typeof parseCuratedCatalog>[number];
type Install = (target: InstallTarget) => void;

function InstalledPluginActions({
  serverId,
  plugin,
}: {
  serverId: string;
  plugin: PluginListItem;
}) {
  const { t } = useTranslation();
  const decision = usePluginExecutionDecision(serverId, plugin.id);
  const error = usePluginEvaluationError(serverId, plugin.id) ?? plugin.error;
  const themes = useThemeOptions().filter(
    (option) => option.pluginServerId === serverId && option.id.startsWith(`${plugin.id}/theme/`),
  );
  if (error || plugin.status === "failed") {
    return (
      <Alert
        size="sm"
        variant="error"
        title={t("settings.plugins.status.failed")}
        description={error}
      />
    );
  }
  if (!plugin.enabled || decision === "declined") {
    return (
      <Alert
        size="sm"
        variant="warning"
        title={t(
          !plugin.enabled
            ? "settings.plugins.status.disabled"
            : "settings.plugins.clientExecution.blockedBadge",
        )}
      />
    );
  }
  if (!themes.length) return null;
  return (
    <>
      <Text style={styles.summary}>{t("settings.appearance.theme.chooseForDevice")}</Text>
      <ThemeTiles options={themes} />
      {themes.some((option) => option.selected) ? <ComposerSnowSettings /> : null}
    </>
  );
}

function CuratedCard({
  serverId,
  item,
  installed,
  onInstall,
}: {
  item: Item;
  serverId: string;
  installed?: PluginListItem;
  onInstall: Install;
}) {
  const { t, i18n } = useTranslation();
  const install = useCallback(
    () => onInstall({ kind: "source", preset: { source: item.source, name: item.name } }),
    [item, onInstall],
  );
  const manage = useCallback(
    () => router.push(buildPluginPageRoute(serverId, item.id)),
    [item.id, serverId],
  );
  const image = useMemo(
    () => (item.previewUrl ? { uri: item.previewUrl } : null),
    [item.previewUrl],
  );
  const summary = i18n.language.startsWith("zh") ? (item.summaryZh ?? item.summary) : item.summary;
  return (
    <SettingsCard testID={`curated-${item.id}`}>
      <View style={styles.body}>
        <View style={styles.heading}>
          <View style={styles.title}>
            <Text style={styles.name}>{item.name}</Text>
            {installed ? (
              <Text style={styles.summary}>{t("settings.plugins.gallery.actions.installed")}</Text>
            ) : null}
          </View>
          <Button
            variant={installed ? "secondary" : "default"}
            onPress={installed ? manage : install}
            testID={installed ? `curated-manage-${item.id}` : `curated-install-${item.id}`}
          >
            {t(
              installed
                ? "settings.plugins.gallery.actions.manage"
                : "settings.plugins.gallery.actions.install",
            )}
          </Button>
        </View>
        {installed ? (
          <InstalledPluginActions serverId={serverId} plugin={installed} />
        ) : (
          <Text style={styles.summary}>{summary}</Text>
        )}
        {image && !installed ? (
          <Image
            source={image}
            accessibilityLabel={item.name}
            style={styles.image}
            resizeMode="contain"
          />
        ) : null}
      </View>
    </SettingsCard>
  );
}

// The tab mounts on demand. The public catalog does not receive host identifiers.
export function CuratedTab({
  serverId,
  installed,
  query,
  onInstall,
}: {
  serverId: string;
  installed: readonly PluginListItem[];
  query: string;
  onInstall: Install;
}) {
  const { t } = useTranslation();
  const catalog = useFetchQuery({
    queryKey: ["oh-my-paseo-curated"] as const,
    queryFn: fetchCuratedCatalog,
    dataShape: "value",
    staleTimeMs: 600000,
    refetchOnMount: true,
    retry: false,
  });
  const retry = useCallback(() => void catalog.refetch(), [catalog]);
  if (!catalog.data) {
    if (catalog.isError)
      return (
        <Alert size="sm" variant="error" title={t("settings.plugins.gallery.directory.errorTitle")}>
          <Button variant="outline" onPress={retry}>
            {t("settings.plugins.states.retry")}
          </Button>
        </Alert>
      );
    return <PluginRowsSkeleton testID="curated-loading" />;
  }
  const search = query.trim().toLowerCase();
  const items = catalog.data.filter((item) =>
    [item.id, item.name, item.summary, item.summaryZh].some((text) =>
      text?.toLowerCase().includes(search),
    ),
  );
  return (
    <View style={styles.list}>
      {items.length === 0 ? (
        <Text style={styles.summary}>{t("settings.plugins.gallery.empty.noMatches")}</Text>
      ) : null}
      {items.map((item) => (
        <CuratedCard
          key={item.id}
          item={item}
          serverId={serverId}
          installed={installed.find((p) => p.id === item.id)}
          onInstall={onInstall}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[4] },
  body: { padding: theme.spacing[4], gap: theme.spacing[3] },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  title: { flex: 1 },
  name: { fontSize: theme.fontSize.lg, fontWeight: "600", color: theme.colors.foreground },
  summary: { fontSize: theme.fontSize.base, color: theme.colors.foregroundMuted },
  image: {
    width: "100%",
    maxWidth: 650,
    alignSelf: "center",
    aspectRatio: 1000 / 522,
    borderRadius: 10,
  },
}));
