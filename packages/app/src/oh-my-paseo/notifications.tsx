import { useTranslation } from "react-i18next";
import { isNative } from "@/constants/platform";
import { isOhMyPaseoBuild } from "@/constants/build-profile";
import { NotificationsSection as PaseoNotifications } from "@/components/settings/notifications-section";
import { SettingsSection } from "@/components/settings";
import { Alert } from "@/components/ui/alert";

function LocalNotifications() {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("settings.notifications.title")}>
      <Alert
        size="sm"
        variant="info"
        title={t("workbench.localBuild")}
        description={t("workbench.localPush")}
        testID="notifications-local-build"
      />
    </SettingsSection>
  );
}

export const NotificationsSection =
  isNative && isOhMyPaseoBuild ? LocalNotifications : PaseoNotifications;
