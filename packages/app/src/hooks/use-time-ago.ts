import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { subscribeToRelativeTimeTick, type TickResolution } from "@/utils/relative-time-ticker";
import {
  describeAge,
  describeCompactTimeAgo,
  describeTimeAgo,
  type RelativeTimeLabel,
} from "@/utils/time";

/** A prose relative timestamp ("5m ago") that keeps itself current. See `useCompactTimeAgo`. */
export function useTimeAgo(date: Date | null): string {
  return useLocalizedTimeLabel(date, false);
}

/**
 * A compact relative timestamp that keeps itself current.
 *
 * Call this from the smallest component that renders the text. The state lives there, so a tick
 * re-renders one `<Text>` and nothing above it — the row, the list, and the sidebar are never
 * involved.
 *
 * Two things keep the cost near zero:
 *
 * - **Ticking is not re-rendering.** A tick recomputes the label and only sets state if the
 *   string actually changed. A row reading "3d" is woken hourly and re-renders roughly once a
 *   day, when it becomes "4d".
 * - **The tier follows the label.** As a timestamp ages the label changes more slowly, so the
 *   subscription moves to a slower tier; past a week it unsubscribes for good, because a date
 *   never changes again.
 */
export function useCompactTimeAgo(date: Date | null): string {
  return useLocalizedTimeLabel(date, true);
}

const elapsedKeys = {
  minute: { compact: "workbench.minuteShort", prose: "devices.time.minutesAgo" },
  hour: { compact: "workbench.hourShort", prose: "devices.time.hoursAgo" },
  day: { compact: "workbench.dayShort", prose: "devices.time.daysAgo" },
} as const;

function useLocalizedTimeLabel(date: Date | null, compact: boolean): string {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language ?? "en";
  const describe = useCallback(
    (source: Date): RelativeTimeLabel => {
      if (locale.startsWith("en")) {
        return compact ? describeCompactTimeAgo(source) : describeTimeAgo(source);
      }
      const age = describeAge(source, new Date(), locale);
      if (age.kind === "date") return { label: age.value, resolution: age.resolution };
      if (age.kind === "now")
        return { label: t("devices.time.justNow"), resolution: age.resolution };
      const key = elapsedKeys[age.resolution][compact ? "compact" : "prose"];
      return { label: t(key, { count: age.count }), resolution: age.resolution };
    },
    [compact, locale, t],
  );
  return useRelativeTimeLabel(date, describe);
}

function useRelativeTimeLabel(
  date: Date | null,
  describe: (date: Date) => RelativeTimeLabel,
): string {
  // Keyed on the instant, not the Date object: the store parses a fresh Date on every payload, so
  // depending on identity would tear down and rebuild the subscription for an unchanged time.
  const time = date === null ? null : date.getTime();
  // The label remembers which instant it describes. When a row is handed another time, as a
  // recycled list row is, the first render describes the new time instead of painting the old one.
  const [ticked, setTicked] = useState(() => ({ time, label: describeTime(time, describe) }));
  const label = ticked.time === time ? ticked.label : describeTime(time, describe);

  useEffect(() => {
    if (time === null) {
      setTicked(sameLabel(time, ""));
      return undefined;
    }

    const source = new Date(time);
    let current = describe(source);
    setTicked(sameLabel(time, current.label));

    let unsubscribe: (() => void) | null = null;

    const handleTick = () => {
      const next = describe(source);
      if (next.label !== current.label) {
        setTicked({ time, label: next.label });
      }
      if (next.resolution !== current.resolution) {
        // Aged into a slower tier — or out of them entirely.
        current = next;
        unsubscribe?.();
        unsubscribe = null;
        attach();
        return;
      }
      current = next;
    };

    const attach = () => {
      if (current.resolution === "static") return;
      unsubscribe = subscribeToRelativeTimeTick(current.resolution as TickResolution, handleTick);
    };

    attach();
    return () => {
      unsubscribe?.();
    };
  }, [time, describe]);

  return label;
}

function describeTime(time: number | null, describe: (date: Date) => RelativeTimeLabel): string {
  return time === null ? "" : describe(new Date(time)).label;
}

/** Keeps the state object when it already says this, so a mount does not re-render for nothing. */
function sameLabel(time: number | null, label: string) {
  return (previous: { time: number | null; label: string }) =>
    previous.time === time && previous.label === label ? previous : { time, label };
}
