import { useAddHost } from "@/hosts/add-host";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import QrCode from "lucide-react-native/icons/qr-code";
import Link2 from "lucide-react-native/icons/link-2";
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste";
import ExternalLink from "lucide-react-native/icons/external-link";
import Settings from "lucide-react-native/icons/settings";
import Terminal from "lucide-react-native/icons/terminal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getHostRuntimeStore, isHostRuntimeConnected, useHosts } from "@/runtime/host-runtime";
import { Button } from "@/components/ui/button";
import { resolveAppVersion } from "@/utils/app-version";
import { formatVersionWithPrefix } from "@/desktop/updates/desktop-updates";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { OhMyPaseoWordmark } from "@/components/icons/oh-my-paseo-mark";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { openExternalUrl } from "@/utils/open-external-url";
import { isFdroidBuild, isOhMyPaseoBuild } from "@/constants/build-profile";
import { isNative } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isElectronRuntime } from "@/desktop/host";

interface WelcomeAction {
  key: "scan-qr" | "direct-connection" | "remote-ssh" | "paste-pairing-link";
  label: string;
  testID: string;
  icon: typeof QrCode;
  onPress: () => void;
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scrollView: {
    flex: 1,
  },
  container: (top: number, bottom: number) => ({
    flexGrow: 1,
    paddingHorizontal: theme.spacing[6],
    paddingTop: theme.spacing[6] + top,
    paddingBottom: theme.spacing[6] + bottom,
    alignItems: "center",
    justifyContent: "center",
  }),
  content: {
    width: "100%",
    maxWidth: 418,
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "stretch",
  },
  title: {
    fontSize: theme.fontSize["4xl"],
    letterSpacing: -0.4,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.semibold,
    marginTop: theme.spacing[6],
    marginBottom: theme.spacing[2],
  },
  subtitle: { fontSize: theme.fontSize.lg, lineHeight: 24, color: theme.colors.foregroundMuted },
  actions: {
    marginTop: theme.spacing[6],
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
    borderRadius: theme.borderRadius["2xl"],
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.border,
    marginLeft: theme.spacing[12],
  },
  actionButton: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing[3.5],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[3],
  },
  hover: { backgroundColor: theme.colors.surfaceHover },
  actionCopy: { flex: 1, gap: theme.spacing[1] },
  actionText: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  actionDetail: {
    fontSize: theme.fontSize.sm,
    lineHeight: 19,
    color: theme.colors.foregroundMuted,
  },
  footer: {
    marginTop: theme.spacing[6],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  setupLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  setupLinkText: { color: theme.colors.accentBright, fontSize: theme.fontSize.base },
  versionLabel: {
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    marginTop: theme.spacing[6],
  },
}));

function useAnyHostOnline(serverIds: string[]): string | null {
  const runtime = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
  );
}

export function WelcomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appVersion = resolveAppVersion();
  const appVersionText = formatVersionWithPrefix(appVersion);
  const hosts = useHosts();
  const anyOnlineServerId = useAnyHostOnline(hosts.map((h) => h.serverId));

  useEffect(() => {
    if (!anyOnlineServerId) return;
    router.replace(buildNewWorkspaceRoute({ serverId: anyOnlineServerId }));
  }, [anyOnlineServerId, router]);

  const finishOnboarding = useCallback(
    (serverId?: string) => {
      router.replace(buildNewWorkspaceRoute(serverId ? { serverId } : undefined));
    },
    [router],
  );

  const handleOpenPaseoSite = useCallback(() => {
    void openExternalUrl("https://paseo.sh");
  }, []);

  const handleOpenSettings = useCallback(() => {
    router.push("/settings");
  }, [router]);

  const handleOpenDirect = useAddHost({ method: "direct", onAdded: finishOnboarding });
  const handleOpenRemoteSsh = useAddHost({ method: "ssh", onAdded: finishOnboarding });
  const handleOpenPasteLink = useAddHost({ method: "link", onAdded: finishOnboarding });
  const handleScanQr = useAddHost({ method: "scan", onAdded: finishOnboarding });

  const compact = useIsCompactFormFactor();
  const canScan = isNative && !isFdroidBuild;
  const direct: WelcomeAction = {
    key: "direct-connection",
    label: t("pairing.connectionMethods.direct.title"),
    testID: "welcome-direct-connection",
    icon: Link2,
    onPress: handleOpenDirect,
  };
  const paste: WelcomeAction = {
    key: "paste-pairing-link",
    label: t("pairing.connectionMethods.pasteLink.title"),
    testID: "welcome-paste-pairing-link",
    icon: ClipboardPaste,
    onPress: handleOpenPasteLink,
  };
  // Keep relay pairing methods together on a phone. The browser cannot scan.
  const actions: WelcomeAction[] = compact || canScan ? [paste, direct] : [direct, paste];
  if (canScan)
    actions.unshift({
      key: "scan-qr",
      label: t("pairing.connectionMethods.scanQr.title"),
      testID: "welcome-scan-qr",
      icon: QrCode,
      onPress: handleScanQr,
    });
  if (isElectronRuntime())
    actions.push({
      key: "remote-ssh",
      label: t("pairing.connectionMethods.remoteSsh.title"),
      testID: "welcome-remote-ssh",
      icon: Terminal,
      onPress: handleOpenRemoteSsh,
    });

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.container(insets.top, insets.bottom)}
        showsVerticalScrollIndicator={false}
        testID="welcome-screen"
      >
        <View style={styles.content}>
          <OhMyPaseoWordmark />
          <Text accessibilityRole="header" style={styles.title}>
            {t("workbench.connect")}
          </Text>
          <Text style={styles.subtitle}>
            {canScan ? t("workbench.connectBody") : t("workbench.connectHost")}
          </Text>
          <View style={styles.actions}>
            {actions.map((action, index) => (
              <WelcomeActionButton key={action.key} action={action} first={index === 0} />
            ))}
          </View>

          <View style={styles.footer}>
            <Button
              variant="ghost"
              leftIcon={Settings}
              onPress={handleOpenSettings}
              testID="welcome-open-settings"
            >
              {t("onboarding.actions.settings")}
            </Button>
            {isNative ? (
              <Pressable
                accessibilityRole="link"
                style={styles.setupLink}
                onPress={handleOpenPaseoSite}
              >
                <Text style={styles.setupLinkText}>paseo.sh</Text>
                <DensityIcon icon={ExternalLink} size="sm" color="accentBright" />
              </Pressable>
            ) : null}
          </View>
        </View>
        <Text style={styles.versionLabel}>
          {isOhMyPaseoBuild ? "Oh My Paseo" : "Paseo"} {appVersionText}
        </Text>
      </ScrollView>
    </View>
  );
}

interface WelcomeActionButtonProps {
  first: boolean;
  action: WelcomeAction;
}

const methodDescription = {
  "scan-qr": "workbench.scanHelp",
  "paste-pairing-link": "pairing.connectionMethods.pasteLink.description",
  "direct-connection": "pairing.connectionMethods.direct.description",
  "remote-ssh": "pairing.connectionMethods.remoteSsh.description",
} as const;

function WelcomeActionButton({ action, first }: WelcomeActionButtonProps) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const hover = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const description = t(methodDescription[action.key]);
  return (
    <View onPointerEnter={hover} onPointerLeave={leave}>
      {first ? null : <View style={styles.separator} />}
      <PressHighlight
        style={[styles.actionButton, hovered && styles.hover]}
        highlightStyle={styles.hover}
        onPress={action.onPress}
        testID={action.testID}
        accessibilityRole="button"
        accessibilityLabel={action.label}
        accessibilityHint={description}
      >
        <DensityIcon
          icon={action.icon}
          size="lg"
          color={first ? "accentBright" : "foregroundMuted"}
          strokeWidth={1.8}
        />
        <View style={styles.actionCopy}>
          <Text style={styles.actionText}>{action.label}</Text>
          <Text style={styles.actionDetail}>{description}</Text>
        </View>
        <DensityIcon icon={ChevronRight} size="sm" color="foregroundExtraMuted" />
      </PressHighlight>
    </View>
  );
}
