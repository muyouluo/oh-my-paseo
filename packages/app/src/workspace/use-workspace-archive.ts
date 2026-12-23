import { useCallback, useRef, useSyncExternalStore } from "react";
import type { ToastApi } from "@/components/toast-host";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import type { WorktreeArchiveWarningLabels } from "@/git/worktree-archive-warning";
import { i18n } from "@/i18n/i18next";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { confirmArchiveImpact, readArchiveImpact, interruptsWork } from "./archive-impact";
import {
  archiveWorkspaceWithUndo,
  presentWorkspaceDirectoryLeftBehindNotice,
  supportsWorkspaceArchiveUndo,
} from "@/workspace/archive-undo";
import { parseWorkspaceRef } from "@/workspace/ref";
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
  workspaceKind: WorkspaceDescriptor["workspaceKind"];
  workspaceDirectory: string;
  name: string;
  /** Labels the warning's line counts. Whether to warn comes from the host's git state. */
  diffStat?: { additions: number; deletions: number } | null;
  warningLabels?: WorktreeArchiveWarningLabels;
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

/** One press of Archive, with everything the archive needs from the screen that pressed it. */
interface WorkspaceArchiveRequest extends Omit<ArchiveWorkspaceInput, "warningLabels"> {
  toast: ToastApi;
}

type ConfirmArchive = (
  context: WorkspaceArchiveConfirmContext,
) => Promise<{ force: boolean; impactRevision: string } | null>;

function reportArchiveError(request: WorkspaceArchiveRequest, error: unknown): void {
  request.toast.error(
    error instanceof Error ? error.message : i18n.t("sidebar.workspace.toasts.archiveFailed"),
  );
}

async function inspectAndConfirm(
  request: WorkspaceArchiveRequest,
  context: WorkspaceArchiveConfirmContext,
): Promise<{ force: boolean; impactRevision: string } | null> {
  const client = getHostRuntimeStore().getClient(request.serverId);
  if (!client) {
    request.toast.error(i18n.t("sidebar.workspace.toasts.hostDisconnected"));
    return null;
  }

  try {
    const impact = await readArchiveImpact(client, request);
    if (interruptsWork(impact)) {
      context.onAwaitingConfirmation();
      if (!(await confirmArchiveImpact([{ name: request.name, impact }]))) return null;
    }
    return { force: false, impactRevision: impact.revision };
  } catch (error) {
    reportArchiveError(request, error);
    return null;
  }
}

function startWorkspaceArchive(request: WorkspaceArchiveRequest, confirm: ConfirmArchive): void {
  void runWorkspaceArchiveAttempt({
    workspace: { serverId: request.serverId, workspaceId: request.workspaceId },
    confirm,
    archive: (options) => archiveWorkspaceRecord(request, options),
  });
}

async function archiveWorkspaceRecord(
  request: WorkspaceArchiveRequest,
  options?: { force: boolean; impactRevision?: string },
): Promise<void> {
  const { serverId, workspaceId, toast } = request;
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client) {
    toast.error(i18n.t("sidebar.workspace.toasts.hostDisconnected"));
    return;
  }
  if (!options?.impactRevision) {
    toast.error(i18n.t("archiveBin.archiveChanged"));
    return;
  }
  const workspace = { serverId, workspaceId, impactRevision: options.impactRevision };
  request.onSetHiding?.(true);
  try {
    request.onArchiveStarted(workspace);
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
      const outcome = await archiveWorkspaceOptimistically({
        client,
        workspace,
        force: options?.force,
      });
      if (outcome.status === "archived" && outcome.directoryLeftBehind) {
        presentWorkspaceDirectoryLeftBehindNotice(toast, outcome.directoryLeftBehind);
      }
      purgeArchivedWorkspaceState(workspace);
    }
  } catch (error) {
    reportArchiveError(request, error);
  } finally {
    request.onSetHiding?.(false);
  }
}

export function useWorkspaceArchive(
  input: ArchiveWorkspaceInput | null,
): WorkspaceArchiveController {
  const targetRef = input ? parseWorkspaceRef(input) : null;
  const target = input && targetRef ? input : null;
  const serverId = target?.serverId ?? null;
  const workspaceId = target?.workspaceId ?? null;
  const workspaceKind = target?.workspaceKind ?? null;
  const workspaceDirectory = target?.workspaceDirectory ?? null;
  const name = target?.name ?? null;
  const diffStat = target?.diffStat;
  const onArchiveStarted = target?.onArchiveStarted ?? null;
  const onSetHiding = target?.onSetHiding;
  const toast = useToast();
  // The archive starts after the host answers and you confirm. By then you may have opened another
  // workspace, so the redirect reads the selection from the latest render.
  const onArchiveStartedRef = useRef(onArchiveStarted);
  onArchiveStartedRef.current = onArchiveStarted;

  const readIsConfirming = useCallback(
    () => (targetRef ? isWorkspaceArchiveAttemptPending(targetRef) : false),
    [targetRef],
  );
  const isConfirming = useSyncExternalStore(
    subscribeWorkspaceArchiveAttempts,
    readIsConfirming,
    readIsConfirming,
  );
  const readIsShowingArchiveIndicator = useCallback(
    () => (targetRef ? isWorkspaceArchiveIndicatorVisible(targetRef) : false),
    [targetRef],
  );
  const isShowingArchiveIndicator = useSyncExternalStore(
    subscribeWorkspaceArchiveAttempts,
    readIsShowingArchiveIndicator,
    readIsShowingArchiveIndicator,
  );

  const archive = useCallback(() => {
    if (
      serverId === null ||
      workspaceId === null ||
      workspaceKind === null ||
      workspaceDirectory === null ||
      name === null
    ) {
      return;
    }
    const request: WorkspaceArchiveRequest = {
      serverId,
      workspaceId,
      workspaceKind,
      workspaceDirectory,
      name,
      diffStat,
      toast,
      onArchiveStarted: (workspace) => onArchiveStartedRef.current?.(workspace),
      onSetHiding,
    };

    startWorkspaceArchive(request, (context) => inspectAndConfirm(request, context));
  }, [
    diffStat,
    name,
    onSetHiding,
    serverId,
    toast,
    workspaceDirectory,
    workspaceId,
    workspaceKind,
  ]);

  return {
    archive,
    isConfirming,
    isShowingArchiveIndicator,
  };
}
