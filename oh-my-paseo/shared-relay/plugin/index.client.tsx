import { useRpc, type PluginClientContext, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import { relay } from "./shared/relay";
import { RelaySettings } from "./client/relay-settings";

function Screen(props: PluginSurfaceProps) {
  const call = useRpc(relay);
  return <RelaySettings {...props} key={props.host.id} call={call} ui={ui} />;
}

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "relay",
    title: "远程中继",
    icon: "Network",
    Component: Screen,
  });
  client.addCommandCenterItem({
    id: "relay",
    title: "远程中继",
    icon: "Network",
    context: "global",
    onSelect({ openSettings }) {
      openSettings("relay");
    },
  });
  return () => {};
}
