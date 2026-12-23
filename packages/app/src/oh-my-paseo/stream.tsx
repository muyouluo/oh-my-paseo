import type { ComponentProps } from "react";
import { AgentStreamView as Stream } from "@/agent-stream/view";
import { RelayTurnScope } from "@/relay-desk/turn";
export * from "@/agent-stream/view";

export function AgentStreamView(props: ComponentProps<typeof Stream>) {
  if (!props.serverId) return <Stream {...props} />;
  return (
    <RelayTurnScope serverId={props.serverId} agentId={props.agentId} readOnly={!!props.readOnly}>
      <Stream {...props} />
    </RelayTurnScope>
  );
}
