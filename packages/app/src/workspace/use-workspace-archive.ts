import { useCallback, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import { confirmArchiveImpact, readArchiveImpact, interruptsWork } from "./archive-impact";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { archiveWorkspaceWithUndo, supportsWorkspaceArchiveUndo } from "@/workspace/archive-undo";
import {
  archiveWorkspaceOptimistically,
  isWorkspaceArchiveAttemptPending,
  isWorkspaceArchiveIndicatorVisible,
  runWorkspaceArchiveAttempt,
  subscribeWorkspaceArchiveAttempts,
  type WorkspaceArchiveConfirmContext,
  type WorkspaceArchiveTarget,
} from "@/workspace/workspace-archive";

function purgeArchivedWorkspaceState(input: { serverId: string; workspaceId: string }): void {
  const workspaceKey = buildWorkspaceTabPersistenceKey(input);
  if (workspaceKey) {
    useWorkspaceLayoutStore.getState().purgeWorkspace(workspaceKey);
  }
}

export interface ArchiveWorkspaceInput {
  serverId: string;
  workspaceId: string;
  name: string;
  /** Runs once the archive starts, with the workspace being archived. */
  onArchiveStarted: (workspace: WorkspaceArchiveTarget) => void;
  onSetHiding?: (hiding: boolean) => void;
}

export interface WorkspaceArchiveController {
  archive: () => void;
  /** True from the press until the archive starts or you cancel it, wherever it was pressed. */
  isConfirming: boolean;
  /** True only after a brief delay while waiting on the host's pre-archive check. */
  isShowingArchiveIndicator: boolean;
}

export function useWorkspaceArchive(input: ArchiveWorkspaceInput): WorkspaceArchiveController {
  const { serverId, workspaceId, name, onArchiveStarted, onSetHiding } = input;
  const { t } = useTranslation();
  const toast = useToast();
  // The archive starts after the host answers and you confirm. By then you may have opened another
  // workspace, so the redirect reads the selection from the latest render.
  const onArchiveStartedRef = useRef(onArchiveStarted);
  onArchiveStartedRef.current = onArchiveStarted;

  const archiveWorkspaceRecord = useCallback(
    async (options?: { force: boolean; impactRevision?: string }) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) {
        toast.error(t("sidebar.workspace.toasts.hostDisconnected"));
        return;
      }
      const workspace = { serverId, workspaceId, impactRevision: options?.impactRevision };
      onSetHiding?.(true);
      try {
        onArchiveStartedRef.current(workspace);
        if (supportsWorkspaceArchiveUndo(serverId)) {
          await archiveWorkspaceWithUndo({
            client,
            workspace,
            force: options?.force,
            toast,
            onArchiveCommitted: () => purgeArchivedWorkspaceState(workspace),
          });
        } else {
          // COMPAT(workspaceArchiveUndo): hosts before v0.15.3 cannot undo; remove after 2027-05-06.
          await archiveWorkspaceOptimistically({ client, workspace, force: options?.force });
          purgeArchivedWorkspaceState(workspace);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("sidebar.workspace.toasts.archiveFailed"),
        );
      } finally {
        onSetHiding?.(false);
      }
    },
    [onSetHiding, serverId, t, toast, workspaceId],
  );

  const confirmArchive = useCallback(
    async (context: WorkspaceArchiveConfirmContext) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) {
        toast.error(t("sidebar.workspace.toasts.hostDisconnected"));
        return null;
      }
      try {
        const impact = await readArchiveImpact(client, { serverId, workspaceId });
        if (interruptsWork(impact)) {
          context.onAwaitingConfirmation();
          if (!(await confirmArchiveImpact([{ name, impact }]))) return null;
        }
        return { force: false, impactRevision: impact.revision };
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t("sidebar.workspace.toasts.archiveFailed"),
        );
        return null;
      }
    },
    [serverId, workspaceId, name, t, toast],
  );

  const readIsConfirming = useCallback(
    () => isWorkspaceArchiveAttemptPending({ serverId, workspaceId }),
    [serverId, workspaceId],
  );
  const isConfirming = useSyncExternalStore(
    subscribeWorkspaceArchiveAttempts,
    readIsConfirming,
    readIsConfirming,
  );
  const readIsShowingArchiveIndicator = useCallback(
    () => isWorkspaceArchiveIndicatorVisible({ serverId, workspaceId }),
    [serverId, workspaceId],
  );
  const isShowingArchiveIndicator = useSyncExternalStore(
    subscribeWorkspaceArchiveAttempts,
    readIsShowingArchiveIndicator,
    readIsShowingArchiveIndicator,
  );

  const archive = useCallback(() => {
    void runWorkspaceArchiveAttempt({
      workspace: { serverId, workspaceId },
      confirm: confirmArchive,
      archive: archiveWorkspaceRecord,
    });
  }, [archiveWorkspaceRecord, confirmArchive, serverId, workspaceId]);

  return {
    archive,
    isConfirming,
    isShowingArchiveIndicator,
  };
}
