/**
 * Brief assembly: combines the version, classified issues, PR assessment,
 * and decision pages into the single structured brief object the agent
 * presents, plus a Markdown rendering of the same brief for humans.
 */
import { computeVerdict, isVersionOverdue } from './readiness.js';

const VERDICT_LABELS = {
  READY: 'READY',
  READY_WITH_RISKS: 'READY WITH RISKS',
  NOT_READY: 'NOT READY',
  RELEASED: 'RELEASED',
};

/**
 * @param {object} input
 * @param {string} input.projectKey
 * @param {object} input.version        shaped version
 * @param {object[]} input.issues       shaped issues (full list for the brief)
 * @param {object} input.issueSummary   output of classifyIssues
 * @param {object|null} input.pullRequests
 *   { available: boolean, note?: string, summary?: object, items?: object[] }
 *   — null when the caller did not ask for a PR section at all.
 * @param {object[]} input.decisionPages shaped Confluence pages
 * @param {Date|string} input.now
 */
export function assembleBrief({
  projectKey,
  version,
  issues,
  issueSummary,
  pullRequests,
  decisionPages,
  now,
}) {
  const prSummary = pullRequests?.available ? pullRequests.summary : null;
  const { verdict, reasons, risks } = computeVerdict({
    version,
    issueSummary,
    prSummary,
    now,
  });

  const brief = {
    project: projectKey,
    version: {
      name: version.name,
      released: version.released,
      releaseDate: version.releaseDate,
      overdue: isVersionOverdue(version, now),
    },
    verdict,
    verdictReasons: reasons,
    risks,
    progress: {
      total: issueSummary.total,
      done: issueSummary.doneCount,
      open: issueSummary.openCount,
      completionPct: issueSummary.completionPct,
    },
    blockers: issueSummary.blockers,
    staleIssues: issueSummary.stale,
    unassignedIssues: issueSummary.unassigned,
    openIssues: issues
      .filter((i) => i.statusCategory !== 'done')
      .map((i) => ({
        key: i.key,
        summary: i.summary,
        status: i.status,
        priority: i.priority,
        assignee: i.assignee,
      })),
    pullRequests: pullRequests
      ? {
          available: pullRequests.available,
          note: pullRequests.note ?? null,
          total: pullRequests.available ? pullRequests.summary.total : 0,
          awaitingReview: pullRequests.available
            ? pullRequests.summary.awaitingReview
            : [],
          stale: pullRequests.available ? pullRequests.summary.stale : [],
        }
      : { available: false, note: null, total: 0, awaitingReview: [], stale: [] },
    decisionPages: decisionPages.map((p) => ({
      title: p.title,
      space: p.spaceName ?? p.spaceKey,
      lastModified: p.lastModified,
      path: p.path,
    })),
    generatedAt: new Date(now).toISOString(),
  };

  brief.markdown = renderBriefMarkdown(brief);
  return brief;
}

function issueLine(ref) {
  const owner = ref.assignee ?? 'unassigned';
  return `- ${ref.key} — ${ref.summary} [${ref.status}, ${ref.priority}, ${owner}]`;
}

function prLine(ref) {
  const author = ref.author ?? 'unknown author';
  return `- #${ref.id} — ${ref.title} (by ${author}, ${ref.approvals} approval(s), last updated ${ref.updatedDaysAgo}d ago)`;
}

/** Renders the structured brief as Markdown. Pure and deterministic. */
export function renderBriefMarkdown(brief) {
  const lines = [];
  const v = brief.version;
  lines.push(`# ShipBrief — ${brief.project} ${v.name}`);
  lines.push('');
  lines.push(`**Verdict: ${VERDICT_LABELS[brief.verdict] ?? brief.verdict}**`);
  if (v.released) {
    lines.push(`This version was released${v.releaseDate ? ` on ${v.releaseDate}` : ''}.`);
  } else if (v.releaseDate) {
    lines.push(
      v.overdue
        ? `Release date ${v.releaseDate} has passed — this version is overdue.`
        : `Target release date: ${v.releaseDate}.`
    );
  }
  for (const reason of brief.verdictReasons) lines.push(`- ${reason}`);
  lines.push('');
  lines.push(
    `Progress: ${brief.progress.done}/${brief.progress.total} issues done (${brief.progress.completionPct}%), ${brief.progress.open} open.`
  );
  lines.push('');

  lines.push('## Open blockers');
  if (brief.blockers.length === 0) lines.push('None.');
  else brief.blockers.forEach((b) => lines.push(issueLine(b)));
  lines.push('');

  lines.push('## Stale issues (no update in 7+ days)');
  if (brief.staleIssues.length === 0) lines.push('None.');
  else brief.staleIssues.forEach((i) => lines.push(issueLine(i)));
  lines.push('');

  lines.push('## Unassigned open issues');
  if (brief.unassignedIssues.length === 0) lines.push('None.');
  else brief.unassignedIssues.forEach((i) => lines.push(issueLine(i)));
  lines.push('');

  if (brief.pullRequests.available || brief.pullRequests.note) {
    lines.push('## Pull requests');
  }
  if (!brief.pullRequests.available) {
    if (brief.pullRequests.note) lines.push(brief.pullRequests.note);
  } else {
    lines.push(`${brief.pullRequests.total} open pull request(s).`);
    if (brief.pullRequests.awaitingReview.length > 0) {
      lines.push('Awaiting any approval:');
      brief.pullRequests.awaitingReview.forEach((pr) => lines.push(prLine(pr)));
    }
    if (brief.pullRequests.stale.length > 0) {
      lines.push('Stale (no update in 3+ days):');
      brief.pullRequests.stale.forEach((pr) => lines.push(prLine(pr)));
    }
    if (
      brief.pullRequests.awaitingReview.length === 0 &&
      brief.pullRequests.stale.length === 0
    ) {
      lines.push('All open pull requests have at least one approval and recent activity.');
    }
  }
  lines.push('');

  lines.push('## Decision pages');
  if (brief.decisionPages.length === 0) {
    lines.push('No matching Confluence pages found.');
  } else {
    brief.decisionPages.forEach((p) =>
      lines.push(`- ${p.title}${p.space ? ` (${p.space})` : ''}`)
    );
  }
  lines.push('');

  if (brief.risks.length > 0) {
    lines.push('## Risks');
    brief.risks.forEach((r) => lines.push(`- ${r}`));
    lines.push('');
  }
  lines.push(`_Generated ${brief.generatedAt} by ShipBrief._`);
  return lines.join('\n');
}
