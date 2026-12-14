import type { CommandCenterContribution, CommandCenterSublist } from "./contributions";
import {
  buildContributionSections,
  compareByRecency,
  compareCommandCenterScores,
  joinSubtitleParts,
  scoreSearchFields,
  type CommandCenterScore,
  LEADING_SECTION_BAND,
  PINNED_SECTION_BAND,
  type CommandCenterFileResult,
  type CommandCenterResult,
  type CommandCenterResultSection,
  type CommandCenterWorkspaceResult,
} from "./results";
import type { CommandCenterTab } from "./tabs";
import type { WorkspaceRanker } from "./workspace-search";

/**
 * How many workspaces All leads with before anything is typed. Background workspaces are left
 * out, as the sidebar leaves them out by default.
 */
const RECENT_WORKSPACE_LIMIT = 3;

export interface CommandCenterSectionTitles {
  recentWorkspaces: string;
  workspaces: string;
  files: string;
}

export interface CommandCenterSectionsInput {
  tab: CommandCenterTab;
  /** Active drill-down sub-list, or null when viewing the root tabs. */
  sublist?: CommandCenterSublist | null;
  query: string;
  rankWorkspaces: WorkspaceRanker;
  workspaces: readonly CommandCenterWorkspaceResult[];
  /**
   * Archived workspaces the hosts found: for the query at root, where there are none without
   * one, and for the archived sub-list, which lists the latest without a query.
   */
  archivedWorkspaces: readonly CommandCenterWorkspaceResult[];
  /**
   * The host matched the archived workspaces for this exact query. Its search forgives typos,
   * so its matches stay even when the client cannot score them. Results from the previous
   * query must match on their own.
   */
  archivedMatchedByHost: boolean;
  /** Closes the archived sub-list when the hosts hold more than it lists. */
  archivedFootnote?: string;
  /**
   * The sidebar's Show background preference. Without a query, Workspaces lists background
   * workspaces only when the sidebar does; a query finds them either way.
   */
  showBackground: boolean;
  /** The open workspace's result ID. Recent workspaces leaves it out: the user is already there. */
  currentWorkspaceId: string | null;
  contributions: readonly CommandCenterContribution[];
  files: readonly CommandCenterFileResult[];
  /** The open workspace's archived agents, as its host matched them for the query. */
  archivedAgents?: readonly CommandCenterResult[];
  titles: CommandCenterSectionTitles;
}

function recentWorkspacesSection(input: CommandCenterSectionsInput): CommandCenterResultSection {
  const recent = input
    .rankWorkspaces(input.workspaces, "")
    .filter((workspace) => workspace.id !== input.currentWorkspaceId && !workspace.background)
    .slice(0, RECENT_WORKSPACE_LIMIT);
  return {
    id: "recent-workspaces",
    band: LEADING_SECTION_BAND,
    rank: 0,
    title: input.titles.recentWorkspaces,
    results: recent,
  };
}

/** Active matches first; archived ones are appended, so active rows never move when they land. */
function workspacesSection(input: CommandCenterSectionsInput): CommandCenterResultSection {
  const listed =
    input.query.trim() || input.showBackground
      ? input.workspaces
      : input.workspaces.filter((workspace) => !workspace.background);
  const active = input.rankWorkspaces(listed, input.query);
  const archived = input.query.trim()
    ? input.rankWorkspaces(input.archivedWorkspaces, input.query, {
        keepUnmatched: input.archivedMatchedByHost,
      })
    : [];
  return {
    id: "workspaces",
    band: PINNED_SECTION_BAND,
    rank: 2,
    title: input.titles.workspaces,
    results: [...active, ...archived],
  };
}

function filesSection(
  input: CommandCenterSectionsInput,
  options: { hideTitle?: boolean } = {},
): CommandCenterResultSection {
  // File rows are matched by the daemon, so they carry no client-side score and cannot be
  // relevance-compared against the rows that do. Pinning them keeps the section comparator
  // total: band is decided before any score is read.
  return {
    id: "files",
    band: PINNED_SECTION_BAND,
    rank: 4,
    title: options.hideTitle ? undefined : input.titles.files,
    results: input.files,
  };
}

function byLatestActivity(
  left: CommandCenterWorkspaceResult,
  right: CommandCenterWorkspaceResult,
): number {
  return (right.activityAt?.getTime() ?? 0) - (left.activityAt?.getTime() ?? 0);
}

/**
 * The hosts already matched these. Ranking only names the agent a row matched through; the
 * order stays latest archived first.
 */
function archivedListSection(input: CommandCenterSectionsInput): CommandCenterResultSection {
  return {
    id: "archived-workspaces",
    band: PINNED_SECTION_BAND,
    rank: 0,
    // `Array.from` copies before sorting: Hermes has no `toSorted`.
    results: Array.from(
      input.rankWorkspaces(input.archivedWorkspaces, input.query, { keepUnmatched: true }),
    ).sort(byLatestActivity),
    footnote: input.archivedFootnote,
  };
}

/** Only the root All tab treats @ as a shortcut. File and workspace searches keep it literal. */
export function isAgentQuery(tab: CommandCenterTab, query: string): boolean {
  return tab === "all" && query.trimStart().startsWith("@");
}

export function agentResults(
  workspaces: readonly CommandCenterWorkspaceResult[],
  query: string,
  showBackground: boolean,
): CommandCenterWorkspaceResult[] {
  const term = query.trimStart().slice(1).trim();
  const matches: { row: CommandCenterWorkspaceResult; score: CommandCenterScore | null }[] = [];
  for (const workspace of workspaces) {
    if (workspace.archived || (workspace.background && !showBackground)) continue;
    for (const agent of workspace.agents) {
      const subtitle = joinSubtitleParts([agent.provider, workspace.title, workspace.subtitle]);
      const score = term
        ? scoreSearchFields(term, { visible: [agent.title, subtitle], hidden: [] })
        : null;
      if (term && !score) continue;
      matches.push({
        score,
        row: {
          ...workspace,
          id: `${workspace.id}:agent:${agent.id}`,
          title: agent.title,
          subtitle,
          agentProvider: agent.provider,
          activityAt: agent.activityAt ?? null,
          run: () => workspace.openAgent(agent.id),
        },
      });
    }
  }
  matches.sort(
    (a, b) =>
      (a.score && b.score ? compareCommandCenterScores(a.score, b.score) : 0) ||
      compareByRecency(a.row, b.row),
  );
  return matches.map(({ row }) => row);
}

/**
 * The sections the current Command Center view shows. When a sub-list is active it owns the
 * whole list; otherwise All mixes top-level results and leads with recent workspaces until
 * something is typed, while Workspaces and Actions list their own kind.
 */
export function buildCommandCenterSections(
  input: CommandCenterSectionsInput,
): CommandCenterResultSection[] {
  if (input.sublist) {
    if (input.sublist.kind === "workspace-files") {
      return [filesSection(input, { hideTitle: true })];
    }
    if (input.sublist.kind === "archived-workspaces") {
      return [archivedListSection(input)];
    }
    if (input.sublist.kind === "archived-agents") {
      // The host matched these, typos forgiven, and they stay latest archived first.
      return [
        {
          id: "archived-agents",
          band: PINNED_SECTION_BAND,
          rank: 0,
          results: input.archivedAgents ?? [],
        },
      ];
    }
    return buildContributionSections(input.sublist.items, input.query, {
      includeQueryOnly: true,
      hideSectionTitle: true,
    });
  }
  if (isAgentQuery(input.tab, input.query)) {
    return [
      {
        id: "agents",
        band: LEADING_SECTION_BAND,
        rank: 0,
        results: agentResults(input.workspaces, input.query, input.showBackground),
      },
    ];
  }
  switch (input.tab) {
    case "all": {
      const actions = buildContributionSections(input.contributions, input.query);
      if (!input.query.trim()) return [recentWorkspacesSection(input), ...actions];
      return [...actions, workspacesSection(input)];
    }
    case "workspaces":
      return [workspacesSection(input)];
    case "actions":
      return buildContributionSections(input.contributions, input.query, {
        includeQueryOnly: true,
      });
  }
}
