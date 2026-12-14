import { useTranslation } from "react-i18next";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { withUnistyles } from "react-native-unistyles";
import {
  mutedIconColorMapping,
  useIconButtonChromeGlyphSize,
} from "@/components/ui/icon-button-chrome";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsCompactFormFactor } from "@/constants/layout";

const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

/** Spins during a refresh. The sidebar targets Antigravity, the Usage header targets all reports. */
export function UsageRefreshButton({
  busy,
  onRefresh,
  label,
  testID = "usage-refresh-all",
}: {
  busy: boolean;
  onRefresh: () => void;
  label?: string;
  testID?: string;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const iconSize = useIconButtonChromeGlyphSize("small", compact);
  return (
    <ToolbarButton
      label={label ?? t("providerUsage.refreshAll")}
      compact={compact}
      disabled={busy}
      onPress={onRefresh}
      testID={testID}
    >
      {busy ? (
        <ThemedLoadingSpinner size={iconSize} uniProps={mutedIconColorMapping} />
      ) : (
        <ThemedRotateCw size={iconSize} uniProps={mutedIconColorMapping} />
      )}
    </ToolbarButton>
  );
}
