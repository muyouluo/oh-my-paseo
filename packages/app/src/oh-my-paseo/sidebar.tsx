import { useMemo, type ComponentProps } from "react";
import { SidebarWorkspaceList as WorkspaceList } from "@/components/sidebar/workspaces";
import { RelaySidebarButton, RelaySidebarScope } from "@/relay-desk/sidebar";
export * from "@/components/sidebar/workspaces";

export function SidebarWorkspaceList(props: ComponentProps<typeof WorkspaceList>) {
  const leading = useMemo(
    () => (
      <>
        {props.leading}
        <RelaySidebarButton />
      </>
    ),
    [props.leading],
  );
  return (
    <RelaySidebarScope onNavigate={props.onBeforeCreateNavigate}>
      <WorkspaceList {...props} leading={leading} />
    </RelaySidebarScope>
  );
}
