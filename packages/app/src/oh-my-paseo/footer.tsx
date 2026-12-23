import type { ComponentProps } from "react";
import { AssistantTurnFooter as Footer } from "@/components/message";
import { RelayTurnButton } from "@/relay-desk/turn-button";
export * from "@/components/message";

export function AssistantTurnFooter(props: ComponentProps<typeof Footer>) {
  return (
    <>
      <RelayTurnButton time={props.completedAt} getContent={props.getContent} />
      <Footer {...props} />
    </>
  );
}
