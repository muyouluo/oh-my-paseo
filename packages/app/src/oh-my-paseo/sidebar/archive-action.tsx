import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Archive from "lucide-react-native/icons/archive";
import { useArchiveAction } from "../client-slots";
import { foregroundIconColorMapping } from "@/components/ui/icon-color";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";

const ThemedArchive = withUnistyles(Archive);
export function ArchiveAction({ glyphSize }: { glyphSize: number }) {
  const { t } = useTranslation();
  const archive = useArchiveAction();
  if (!archive) return null;
  return (
    <ToolbarButton
      size="floating"
      compact
      label={t(archive.labelKey)}
      onPress={archive.open}
      testID="sidebar-archive-bin"
    >
      <ThemedArchive size={glyphSize} uniProps={foregroundIconColorMapping} />
    </ToolbarButton>
  );
}
