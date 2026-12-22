import { createContext, useCallback, useContext } from "react";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Path } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { identityForeground } from "@/styles/identity-colors";
import type { Theme } from "@/styles/theme";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";

const markColors = (theme: Theme) => ({
  upper: identityForeground("violet", theme.colorScheme),
  lower: identityForeground("teal", theme.colorScheme),
  endpoint: theme.colors.accentBright,
});

const Mark = withUnistyles(function Mark({
  upper,
  lower,
  endpoint,
  size,
}: {
  upper: string;
  lower: string;
  endpoint: string;
  size: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4 5 C13 5 9 12 18 12" stroke={upper} strokeWidth={2.3} />
      <Path d="M4 19 C13 19 9 12 18 12" stroke={lower} strokeWidth={2.3} />
      <Circle cx={4} cy={5} r={2.8} fill={upper} />
      <Circle cx={4} cy={19} r={2.8} fill={lower} />
      <Circle cx={19} cy={12} r={3.6} fill={endpoint} />
    </Svg>
  );
});

export function RelayMark({ size = 20 }: { size?: number }) {
  return <Mark size={size} uniProps={markColors} />;
}

export type StartRelay = (text: string, time: Date) => void;
export const TurnContext = createContext<StartRelay | null>(null);

export function RelayTurnButton({ getContent, time }: { getContent?: () => string; time?: Date }) {
  const start = useContext(TurnContext);
  const { t } = useTranslation();
  const open = useCallback(() => {
    if (getContent && time) start?.(getContent(), time);
  }, [start, getContent, time]);
  if (!start || !getContent || !time) return null;
  return (
    <ToolbarButton testID="relay-turn" label={t("relayDesk.pin")} onPress={open} compact>
      <RelayMark size={16} />
    </ToolbarButton>
  );
}
