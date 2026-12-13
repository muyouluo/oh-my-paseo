import ImportIcon from "lucide-react-native/icons/import";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export function ComposerImportPill({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      testID="composer-import-agent-pill"
      variant="ghost"
      leftIcon={ImportIcon}
      onPress={onPress}
      numberOfLines={1}
    >
      {t("importSession.title")}
    </Button>
  );
}
