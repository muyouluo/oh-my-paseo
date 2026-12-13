import { useCallback, useMemo } from "react";
import { type PluginScreenProps, useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { Pressable, StyleSheet, ScrollView, Text, View } from "react-native";
import { listTurns, type Turn } from "../shared/turns";

const labels = {
  running: "执行中",
  completed: "已完成",
  failed: "失败",
  canceled: "已取消",
  interrupted: "已中断",
};

function duration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return seconds < 60
    ? seconds + " 秒"
    : Math.floor(seconds / 60) + " 分 " + (seconds % 60) + " 秒";
}

function makeStyles(theme: PluginScreenProps["theme"], compact: boolean) {
  const c = theme.colors;
  const gap = compact ? 14 : 22;
  return StyleSheet.create({
    scroll: { flex: 1, backgroundColor: c.surface0 },
    content: { width: "100%", maxWidth: 840, alignSelf: "center", padding: gap, gap },
    heading: { color: c.foreground, fontWeight: "600", fontSize: theme.fontSize?.["2xl"] ?? 22 },
    small: { color: c.foregroundMuted, fontSize: theme.fontSize?.sm ?? 13 },
    normal: { color: c.foreground },
    strip: { flexDirection: "row", gap },
    metric: { flex: 1, gap: 4 },
    count: { fontSize: theme.fontSize?.["3xl"] ?? 26, fontWeight: "600", color: c.foreground },
    warning: { fontSize: theme.fontSize?.["3xl"] ?? 26, fontWeight: "600", color: c.statusWarning },
    card: { backgroundColor: c.surface1, borderRadius: 12, padding: 14, gap: 8 },
    cardTop: { flexDirection: "row", gap: 10 },
    title: { flex: 1, fontWeight: "600", color: c.foreground },
    blocked: { color: c.statusWarning },
    running: { color: c.accent },
    failed: { color: c.statusDanger },
    completed: { color: c.statusSuccess },
    interrupted: { color: c.foregroundMuted },
    canceled: { color: c.foregroundMuted },
  });
}

type Styles = ReturnType<typeof makeStyles>;
type RowProps = Pick<PluginScreenProps, "navigation"> & { row: Turn; now: number; styles: Styles };
function RecordRow({ row, now, styles, navigation }: RowProps) {
  const open = useCallback(
    () => navigation?.openAgent({ agentId: row.agentId }),
    [navigation, row.agentId],
  );
  const style = row.pending ? styles.blocked : styles[row.state];
  return (
    <Pressable accessibilityRole="button" disabled={!navigation} onPress={open} style={styles.card}>
      <View style={styles.cardTop}>
        <Text numberOfLines={2} style={styles.title}>
          {row.title}
        </Text>
        <Text style={style}>{row.pending ? "等待处理" : labels[row.state]}</Text>
      </View>
      <Text style={styles.small}>
        {row.provider} · {new Date(row.startedAt).toLocaleTimeString("zh-CN", { hour12: false })} ·{" "}
        {duration(row.elapsedMs ?? now - row.startedAt)} · {row.requests} 次请求
      </Text>
    </Pressable>
  );
}

function Metrics({
  data,
  styles,
  navigation,
}: { data: Turn[]; styles: Styles } & Pick<PluginScreenProps, "navigation">) {
  const now = Date.now();
  const count = data.filter((row) => row.state === "running").length;
  const pending = data.reduce((n, row) => n + row.pending, 0);
  const items = [
    { label: "执行中", value: count },
    { label: "待处理请求", value: pending },
    { label: "已结束", value: data.length - count },
  ];
  return (
    <>
      <View style={styles.strip}>
        {items.map(({ value, label }) => (
          <View key={label} style={styles.metric}>
            <Text style={label === "待处理请求" && pending ? styles.warning : styles.count}>
              {value}
            </Text>
            <Text style={styles.small}>{label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.small}>
        显示本次启动后的所有进行中任务和最近 50 个已结束轮次。选择记录可返回会话。
      </Text>
      {data.length === 0 && (
        <Text style={styles.normal}>发送第一条任务后，这里会显示耗时和交互请求数。</Text>
      )}
      {data.map((row) => (
        <RecordRow key={row.sequence} row={row} now={now} navigation={navigation} styles={styles} />
      ))}
    </>
  );
}

export function Overview({ host, theme, layout, navigation }: PluginScreenProps) {
  const read = useRpc(listTurns);
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { data, isPending, isError } = useQuery({
    queryKey: ["oh-my-paseo-turns", host.id],
    queryFn: () => read({}),
    refetchInterval: 2500,
    retry: 1,
  });
  return (
    <ScrollView style={styles.scroll}>
      <View style={styles.content}>
        <Text style={styles.heading}>任务概览</Text>
        {isError && <Text style={styles.failed}>工作机暂时不可用，正在重新获取记录。</Text>}
        {isPending && <Text style={styles.small}>正在读取任务…</Text>}
        {data && <Metrics data={data} styles={styles} navigation={navigation} />}
      </View>
    </ScrollView>
  );
}
