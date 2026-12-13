import { ThemePicker } from "@/appearance/theme-picker";
import { AppearancePreview } from "@/screens/settings/appearance/appearance-preview";
import { isOhMyPaseoBuild } from "@/constants/build-profile";

export function AppearanceStep() {
  return (
    <>
      <ThemePicker />
      {isOhMyPaseoBuild ? <AppearancePreview /> : null}
    </>
  );
}
