import { expect, type Locator, type Page } from "@playwright/test";
import { createMockIdleAgent } from "./archive-tab";
import { daemonWsRoutePattern } from "./daemon-port";
import { seedWorkspace, type SeedDaemonClient, type SeededWorkspace } from "./seed-client";
import { getServerId } from "./server-id";
import { parseWsJsonFrame } from "./ws-frames";

export interface SeededRepo extends SeededWorkspace {
  /** Another workspace in the same project, optionally with an agent that has finished. */
  addWorkspace(title: string, options?: { agentTitle?: string }): Promise<string>;
}

export async function seedRepo(title: string): Promise<SeededRepo> {
  const seeded = await seedWorkspace({ repoPrefix: "sidebar-archived-", title });
  return {
    ...seeded,
    addWorkspace: async (workspaceTitle, options) => {
      const created = await seeded.client.createWorkspace({
        source: { kind: "directory", path: seeded.repoPath, projectId: seeded.projectId },
        title: workspaceTitle,
      });
      if (!created.workspace) throw new Error(created.error ?? "Failed to create workspace");
      if (options?.agentTitle) {
        await createMockIdleAgent(seeded.client, {
          cwd: seeded.repoPath,
          workspaceId: created.workspace.id,
          title: options.agentTitle,
        });
      }
      return created.workspace.id;
    },
  };
}

/** Drops what earlier specs on this worker's daemon left archived. */
export async function forgetArchivedWorkspaces(client: SeedDaemonClient): Promise<void> {
  for (;;) {
    const { workspaces } = await client.listArchivedWorkspaces({
      limit: 200,
      includeBackground: true,
    });
    if (workspaces.length === 0) return;
    for (const projectId of new Set(workspaces.map((workspace) => workspace.projectId))) {
      await client.removeProject(projectId);
    }
  }
}

interface RequestFrame {
  message?: { type?: string; requestId?: string; query?: string; workspaceId?: string };
}

type HostRequest = NonNullable<RequestFrame["message"]>;

type HostAnswer = "answer" | "refuse" | "hold";

/**
 * The host answers each request as `decide` says: as usual, with `error`, or only once the
 * returned function is called.
 */
async function routeHostRequests(
  page: Page,
  decide: (request: HostRequest) => HostAnswer,
  error: string,
): Promise<() => void> {
  const held: (() => void)[] = [];
  let released = false;
  await page.routeWebSocket(daemonWsRoutePattern(), (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => ws.send(message));
    ws.onMessage((message) => {
      const request = parseWsJsonFrame<RequestFrame>(message)?.message;
      const answer = request ? decide(request) : "answer";
      if (answer === "answer" || (answer === "hold" && released) || !request) {
        server.send(message);
        return;
      }
      if (answer === "hold") {
        held.push(() => server.send(message));
        return;
      }
      ws.send(
        JSON.stringify({
          type: "session",
          message: {
            type: "rpc_error",
            payload: {
              requestId: request.requestId,
              requestType: request.type,
              error,
              code: "transport",
            },
          },
        }),
      );
    });
  });
  return () => {
    // The pending UI can paint before Playwright receives the outgoing request.
    released = true;
    for (const send of held.splice(0)) send();
  };
}

/** The host answers everything except the requests `fails` picks, which get `error`. */
async function failHostRequests(
  page: Page,
  fails: (request: HostRequest) => boolean,
  error: string,
): Promise<void> {
  await routeHostRequests(page, (request) => (fails(request) ? "refuse" : "answer"), error);
}

export async function failArchiveSearch(page: Page, query: string): Promise<void> {
  await failHostRequests(
    page,
    (request) => request.type === "workspace.archive.list.request" && request.query === query,
    "Test archive search failure.",
  );
}

/** The host fails every question about whether it holds one workspace archived. */
export async function failArchiveLookup(page: Page, workspaceId: string): Promise<void> {
  await failHostRequests(
    page,
    (request) =>
      request.type === "workspace.archive.list.request" && request.workspaceId === workspaceId,
    "Test archive lookup failure.",
  );
}

/**
 * The host refuses the first unarchive and holds the second until the returned function is
 * called. It answers the rest at once.
 */
export async function refuseFirstUnarchiveAndHoldSecond(page: Page): Promise<() => void> {
  let unarchives = 0;
  return routeHostRequests(
    page,
    (request) => {
      if (request.type !== "workspace.recovery.restore.request") return "answer";
      unarchives += 1;
      if (unarchives === 1) return "refuse";
      return unarchives === 2 ? "hold" : "answer";
    },
    "Test unarchive failure.",
  );
}

/**
 * Archives one at a time, each at a later millisecond than the one before. A host can archive
 * two within a millisecond, and the list then orders them by ID, not by which came last.
 */
export async function archiveInOrder(
  client: SeedDaemonClient,
  workspaceIds: readonly string[],
): Promise<void> {
  for (const workspaceId of workspaceIds) {
    const result = await client.archiveWorkspace(workspaceId);
    if (!result.archivedAt) throw new Error(result.error ?? "Failed to archive workspace");
    await expect.poll(() => Date.now()).toBeGreaterThan(Date.parse(result.archivedAt));
  }
}

export function archivedHeader(page: Page): Locator {
  return page.getByTestId("sidebar-archived-section-header");
}

/** An archived workspace's row in the Command Center's Archived list or search results. */
export function archivedResult(page: Page, workspaceId: string, serverId = getServerId()): Locator {
  return page
    .getByTestId("command-center-panel")
    .getByTestId(`command-center-workspace-${serverId}:${workspaceId}`);
}

export function liveRow(page: Page, workspaceId: string): Locator {
  return page.getByTestId(`sidebar-workspace-row-${getServerId()}:${workspaceId}`);
}

function liveList(page: Page): Locator {
  return page.locator(
    '[data-testid="sidebar-project-workspace-list-scroll"], [data-testid="sidebar-status-list-scroll"]',
  );
}

export async function scrollLiveList(page: Page, to: "top" | "end"): Promise<void> {
  await liveList(page).evaluate((element, edge) => {
    element.scrollTop = edge === "top" ? 0 : element.scrollHeight;
  }, to);
}

/** How far the live list is scrolled, to tell whether something moved it. */
export function liveListScrollOffset(page: Page): Promise<number> {
  return liveList(page).evaluate((element) => element.scrollTop);
}

/** The fade scrim selector, kept to verify the cut-off fade stays absent. */
export function listCutOffFade(page: Page): Locator {
  return page.getByTestId("sidebar-list-cut-off-fade");
}

/** The titles the command center's archived list shows, top to bottom. */
export async function expectArchivedList(panel: Locator, titles: readonly string[]): Promise<void> {
  const rows = panel.locator(`[data-testid^="command-center-workspace-${getServerId()}:"]`);
  await expect(rows).toHaveCount(titles.length, { timeout: 30_000 });
  for (const [index, title] of titles.entries()) {
    await expect(rows.nth(index)).toContainText(title);
  }
}

/** Each result's time reads in full. Text cut off by an ellipsis still has all of it in the DOM. */
export async function expectResultTimesUncut(panel: Locator, count: number): Promise<void> {
  const times = panel.getByTestId("command-center-result-timestamp");
  await expect(times).toHaveCount(count, { timeout: 30_000 });
  await expect
    .poll(() => times.evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth)))
    .toHaveLength(0);
}
