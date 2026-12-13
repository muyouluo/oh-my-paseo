import { useCallback } from "react";
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Overview } from "./client/overview";

function Shortcut({ currentScreen, openScreen }: PluginSidebarItemProps) {
  const onPress = useCallback(() => openScreen({ screenId: "overview" }), [openScreen]);
  return (
    <SidebarRow icon="Activity" active={currentScreen?.screenId === "overview"} onPress={onPress} />
  );
}

export default function contribute(client: PluginClientContext) {
  const title = "Oh My Paseo · 任务概览";
  client.addScreen({ id: "overview", title, Component: Overview });
  client.addSidebarHeaderItem({ id: "overview", title, Component: Shortcut });
  return () => {};
}
