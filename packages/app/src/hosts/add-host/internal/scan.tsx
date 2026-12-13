import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { DensityIcon } from "@/components/ui/density-icon";
import ImageIcon from "lucide-react-native/icons/image";
import ScanLine from "lucide-react-native/icons/scan-line";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import type { BarcodeScanningResult, BarcodeSettings } from "expo-camera";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { openPairScan, type PairScanState } from "./pair-scan-model";
import { getIsElectron, isWeb } from "@/constants/platform";
import { resolveHostRefusal } from "@/hosts/host-refusal";
import { HostRefusalBody } from "@/hosts/host-refusal-body";
import { PairLinkModal } from "./pair-link-modal";
import { Button } from "@/components/ui/button";

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  body: {
    flex: 1,
    gap: theme.spacing[3],
  },
  cameraWrap: {
    flex: 1,
    minHeight: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  scanFrame: {
    position: "absolute",
    borderWidth: 2,
    borderRadius: theme.borderRadius.xl,
    borderColor: "#FFFFFF",
  },
  bodyScroll: {
    flex: 1,
  },
  bodyContent: {
    flexGrow: 1,
    justifyContent: "center",
    gap: theme.spacing[3],
  },
  actions: {
    gap: theme.spacing[1],
  },
  helperText: {
    color: theme.colors.foregroundMuted,
    textAlign: "center",
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },

  refusalBox: {
    marginTop: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
    alignItems: "center",
    gap: theme.spacing[1],
  },
  permissionCard: {
    marginTop: theme.spacing[4],
    padding: theme.spacing[4],
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  permissionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  permissionBody: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
  permissionButton: { alignSelf: "stretch", marginTop: theme.spacing[1] },
}));

async function pickPairingImage(): Promise<string[] | null> {
  const { launchImageLibraryAsync } = await import("expo-image-picker");
  const { cacheDirectory, deleteAsync } = await import("expo-file-system/legacy");
  const result = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  if (result.canceled) return null;
  const uri = result.assets[0].uri;
  try {
    const codes = await scanFromURLAsync(uri, ["qr"]);
    return codes.map((code) => code.data);
  } finally {
    // Only discard the picker's temporary copy. Never remove the original from Photos.
    if (cacheDirectory && uri.startsWith(`${cacheDirectory}ImagePicker/`)) {
      await deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    }
  }
}

export function PairScanContent({
  onConnected,
  onClose,
  onPaste,
}: {
  onConnected: (serverId: string) => void;
  onClose: () => void;
  onPaste: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const requested = useRef(false);
  const needsSettings = permission?.canAskAgain === false;

  const [scan] = useState(() =>
    openPairScan({
      importConnectionLink: (link) => getHostRuntimeStore().importConnectionLink(link, "hostRoot"),
      onConnected,
    }),
  );
  const scanState = useSyncExternalStore(scan.subscribe, scan.getState, scan.getState);
  useEffect(() => () => scan.close(), [scan]);

  // Permission responses have a new identity on every denial. Only prompt on first use.
  useEffect(() => {
    if (
      isWeb ||
      requested.current ||
      permission?.status !== "undetermined" ||
      !permission.canAskAgain
    )
      return;
    requested.current = true;
    void requestPermission().catch(() => undefined);
  }, [permission, requestPermission]);

  useEffect(() => {
    if (isWeb) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission().catch(() => undefined);
    });
    return () => listener.remove();
  }, [getPermission]);

  // CameraX needs a measured viewport when a bottom sheet is still animating in.
  const [preview, setPreview] = useState<{ width: number; height: number } | null>(null);
  const measurePreview = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width < 1 || height < 1) return;
    setPreview((previous) =>
      previous?.width === width && previous?.height === height ? previous : { width, height },
    );
  }, []);
  const frame = useMemo(() => {
    if (!preview) return null;
    const side = Math.min(300, preview.width * 0.8, preview.height * 0.9);
    return [styles.scanFrame, { width: side, height: side }];
  }, [preview]);

  const handleScan = useCallback(
    (result: BarcodeScanningResult) =>
      scan.scan(typeof result.data === "string" ? result.data : ""),
    [scan],
  );

  const savePasswordPairing = useCallback(
    ({ serverId }: { serverId: string }) => onConnected(serverId),
    [onConnected],
  );
  const handleRequestPermission = useCallback(() => {
    if (needsSettings) {
      void Linking.openSettings().catch(() => undefined);
      return;
    }
    void requestPermission().catch(() => undefined);
  }, [needsSettings, requestPermission]);

  const handleReadImage = useCallback(() => {
    void scan.readImage(pickPairingImage);
  }, [scan]);

  const bodyStyle = useMemo(
    () => [styles.body, { paddingBottom: Math.max(insets.bottom, 16) }],
    [insets.bottom],
  );

  if (isWeb) {
    return (
      <View style={styles.container}>
        <View style={bodyStyle}>
          <View style={styles.permissionCard}>
            <Text style={styles.permissionTitle}>{t("pairing.scan.webUnavailableTitle")}</Text>
            <Text style={styles.permissionBody}>{t("pairing.scan.webUnavailableBody")}</Text>
            <Button style={styles.permissionButton} onPress={onClose}>
              {t("common.actions.back")}
            </Button>
          </View>
        </View>
      </View>
    );
  }

  const granted = Boolean(permission?.granted);
  const active = scanState.status === "scanning";
  const reading = scanState.status === "readingImage";

  return (
    <View style={styles.container}>
      <View style={bodyStyle}>
        {granted && active ? (
          <>
            <View
              style={styles.cameraWrap}
              onLayout={measurePreview}
              collapsable={false}
              testID="pair-scan-camera"
            >
              {preview ? (
                <CameraView
                  style={preview}
                  facing="back"
                  barcodeScannerSettings={BARCODE_SCANNER_SETTINGS}
                  onBarcodeScanned={handleScan}
                />
              ) : null}
              {frame ? <View style={frame} pointerEvents="none" /> : null}
            </View>
            <Text style={styles.helperText}>{t("workbench.scanGuide")}</Text>
          </>
        ) : (
          <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
            {active ? (
              <View style={styles.permissionCard}>
                <DensityIcon icon={ScanLine} color="accentBright" size="lg" sizeAdjustment={6} />
                <Text style={styles.permissionTitle}>
                  {t("pairing.scan.cameraPermissionTitle")}
                </Text>
                <Text style={styles.permissionBody}>{t("pairing.scan.cameraPermissionBody")}</Text>
                <Button
                  style={styles.permissionButton}
                  disabled={!permission}
                  onPress={handleRequestPermission}
                  testID="pair-scan-permission"
                >
                  {needsSettings
                    ? t("workbench.systemSettings")
                    : t("pairing.scan.grantPermission")}
                </Button>
              </View>
            ) : null}
            {scanState.status === "pairing" ? (
              <Text style={styles.helperText}>{t("pairing.scan.pairing")}</Text>
            ) : null}
            <PairScanStoppedError scanState={scanState} />
            {scanState.status === "stopped" ? (
              <Button onPress={scan.scanAgain} testID="pair-scan-again">
                {t("common.actions.retry")}
              </Button>
            ) : null}
          </ScrollView>
        )}
        {active || reading ? (
          <View style={styles.actions}>
            <Button
              leftIcon={ImageIcon}
              loading={reading}
              onPress={handleReadImage}
              testID="pair-scan-image"
            >
              {t("workbench.fromGallery")}
            </Button>
            <Button variant="ghost" disabled={reading} onPress={onPaste} testID="pair-scan-paste">
              {t("pairing.connectionMethods.pasteLink.title")}
            </Button>
          </View>
        ) : null}
      </View>

      <PairLinkModal
        visible={scanState.status === "passwordRequired"}
        passwordRequired={
          scanState.status === "passwordRequired" ? scanState.passwordRequired : undefined
        }
        onClose={scan.closePassword}
        onSaved={savePasswordPairing}
      />
    </View>
  );
}

const BARCODE_SCANNER_SETTINGS: BarcodeSettings = { barcodeTypes: ["qr"] };

function PairScanStoppedError({ scanState }: { scanState: PairScanState }) {
  const { t } = useTranslation();
  if (scanState.status !== "stopped") return null;
  if (scanState.imageFailure) {
    return (
      <Text style={styles.helperText} testID="pair-image-error">
        {t(
          scanState.imageFailure === "invalid"
            ? "workbench.photoInvalid"
            : "workbench.photoUnavailable",
        )}
      </Text>
    );
  }
  if (scanState.helloRejection) {
    const presentation = resolveHostRefusal({
      rejection: scanState.helloRejection,
      hostName: scanState.hostName ?? "host",
      t,
      canUpdateApp: getIsElectron(),
      canScanQr: !isWeb,
    });
    return (
      <View style={styles.refusalBox} testID="pair-scan-refusal">
        <Text style={styles.helperText}>{presentation.title}</Text>
        <HostRefusalBody
          presentation={presentation}
          centered
          numberOfLines={3}
          testIDPrefix="pair-scan-refusal"
        />
      </View>
    );
  }
  if (!scanState.error) return null;
  return (
    <Text style={styles.helperText} dataDetectorType="none">
      {scanState.error}
    </Text>
  );
}
