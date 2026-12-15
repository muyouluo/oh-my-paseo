import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { SettingsCard } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { fetchCuratedCatalog, type parseCuratedCatalog } from "./curated";
import type { InstallTarget } from "./install-sheet";
import { PluginRowsSkeleton } from "./skeletons";

type Item = ReturnType<typeof parseCuratedCatalog>[number];
type Install = (target: InstallTarget) => void;

function CuratedCard({
  item,
  installed,
  onInstall,
}: {
  item: Item;
  installed: boolean;
  onInstall: Install;
}) {
  const { t, i18n } = useTranslation();
  const install = useCallback(
    () => onInstall({ kind: "source", preset: { source: item.source, name: item.name } }),
    [item, onInstall],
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
          <Text style={styles.name}>{item.name}</Text>
          <Button
            variant={installed ? "secondary" : "default"}
            disabled={installed}
            onPress={install}
            testID={`curated-install-${item.id}`}
          >
            {t(
              installed
                ? "settings.plugins.gallery.actions.installed"
                : "settings.plugins.gallery.actions.install",
            )}
          </Button>
        </View>
        <Text style={styles.summary}>{summary}</Text>
        {image ? (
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
  installed,
  query,
  onInstall,
}: {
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
          installed={installed.some((p) => p.id === item.id)}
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
  name: { flex: 1, fontSize: theme.fontSize.lg, fontWeight: "600", color: theme.colors.foreground },
  summary: { fontSize: theme.fontSize.base, color: theme.colors.foregroundMuted },
  image: {
    width: "100%",
    maxWidth: 650,
    alignSelf: "center",
    aspectRatio: 1000 / 522,
    borderRadius: 10,
  },
}));
