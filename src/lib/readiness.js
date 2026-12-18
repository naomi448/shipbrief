/**
 * Readiness engine: deterministic classification and verdict computation.
 *
 * This is the product's core claim — the ship / no-ship verdict is computed
 * here, in code, from shaped data. The Rovo agent only presents it. Every
 * function takes `now` explicitly so behaviour is fully testable.
 */

/** An open issue with no update for this many days counts as stale. */
export const STALE_ISSUE_DAYS = 7;
/** An open PR with no update for this many days counts as stale. */
export const STALE_PR_DAYS = 3;
/** Priorities that block a release while open (Jira default + common custom). */
export const BLOCKER_PRIORITIES = ['Highest', 'Blocker', 'Critical'];

const MS_PER_DAY = 86_400_000;

/** Whole days from an ISO timestamp to `now` (negative if in the future). */
export function daysAgo(isoTimestamp, now) {
  if (!isoTimestamp) return null;
  const then = new Date(isoTimestamp).getTime();
  if (Number.isNaN(then)) return null;
  return Math.floor((new Date(now).getTime() - then) / MS_PER_DAY);
}

function isDone(issue) {
  return issue.statusCategory === 'done';
}

function issueRef(issue, now) {
  return {
    key: issue.key,
    summary: issue.summary,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    assignee: issue.assignee,
    updatedDaysAgo: daysAgo(issue.updated, now),
  };
}

/**
 * Classifies shaped issues of one version into progress, blockers, stale,
 * and unassigned buckets.
 */
export function classifyIssues(issues, now) {
  const open = issues.filter((i) => !isDone(i));
  const doneCount = issues.length - open.length;
  const blockers = open
    .filter((i) => BLOCKER_PRIORITIES.includes(i.priority))
    .map((i) => issueRef(i, now));
  const stale = open
    .filter((i) => (daysAgo(i.updated, now) ?? 0) >= STALE_ISSUE_DAYS)
    .map((i) => issueRef(i, now));
  const unassigned = open
    .filter((i) => !i.assignee)
    .map((i) => issueRef(i, now));
  return {
    total: issues.length,
    doneCount,
    openCount: open.length,
    completionPct: issues.length === 0 ? 100 : Math.round((doneCount / issues.length) * 100),
    blockers,
    stale,
    unassigned,
  };
}

/** Assesses shaped open pull requests: approvals and staleness. */
export function assessPullRequests(pullRequests, now) {
  const awaitingReview = pullRequests
    .filter((pr) => pr.approvals === 0)
    .map((pr) => prRef(pr, now));
  const stale = pullRequests
    .filter((pr) => (daysAgo(pr.updatedOn, now) ?? 0) >= STALE_PR_DAYS)
    .map((pr) => prRef(pr, now));
  return {
    total: pullRequests.length,
    approvedCount: pullRequests.length - awaitingReview.length,
    awaitingReview,
    stale,
  };
}

function prRef(pr, now) {
  return {
    id: pr.id,
    title: pr.title,
    author: pr.author,
    approvals: pr.approvals,
    reviewers: pr.reviewers,
    updatedDaysAgo: daysAgo(pr.updatedOn, now),
    url: pr.url,
  };
}

/** True when the version's release date has passed and it is unreleased. */
export function isVersionOverdue(version, now) {
  if (version.released) return false;
  if (version.overdue) return true;
  if (!version.releaseDate) return false;
  // releaseDate is a plain date (YYYY-MM-DD); compare at day granularity.
  const today = new Date(now).toISOString().slice(0, 10);
  return version.releaseDate < today;
}

/**
 * Computes the verdict.
 *
 * @param {object} input
 * @param {object} input.version       shaped version
 * @param {object} input.issueSummary  output of classifyIssues
 * @param {object|null} input.prSummary output of assessPullRequests, or null
 *                                      when the brief has no PR section
 * @param {Date|string} input.now
 * @returns {{verdict: string, reasons: string[], risks: string[]}}
 *   verdict is one of READY | READY_WITH_RISKS | NOT_READY | RELEASED.
 *   `reasons` justify a NOT_READY verdict; `risks` qualify a ready one.
 */
export function computeVerdict({ version, issueSummary, prSummary, now }) {
  if (version.released) {
    return { verdict: 'RELEASED', reasons: [], risks: [] };
  }
  const reasons = [];
  const risks = [];

  if (issueSummary.blockers.length > 0) {
    const keys = issueSummary.blockers.map((b) => b.key).join(', ');
    reasons.push(
      `${issueSummary.blockers.length} open blocker(s) remain: ${keys}.`
    );
  }
  if (isVersionOverdue(version, now)) {
    reasons.push(
      `The version is overdue — its release date (${version.releaseDate}) has passed and it is still unreleased.`
    );
  }
  if (issueSummary.total === 0) {
    risks.push(
      'No issues are assigned to this version in Jira. Double-check the version name before treating it as ready.'
    );
  }
  if (issueSummary.unassigned.length > 0) {
    risks.push(
      `${issueSummary.unassigned.length} open issue(s) have no assignee: ${issueSummary.unassigned
        .map((i) => i.key)
        .join(', ')}.`
    );
  }
  if (issueSummary.stale.length > 0) {
    risks.push(
      `${issueSummary.stale.length} open issue(s) have not been updated in ${STALE_ISSUE_DAYS}+ days: ${issueSummary.stale
        .map((i) => i.key)
        .join(', ')}.`
    );
  }
  if (prSummary && prSummary.awaitingReview.length > 0) {
    risks.push(
      `${prSummary.awaitingReview.length} open pull request(s) still have no approval: ${prSummary.awaitingReview
        .map((pr) => `#${pr.id}`)
        .join(', ')}.`
    );
  }
  if (prSummary && prSummary.stale.length > 0) {
    risks.push(
      `${prSummary.stale.length} open pull request(s) have not been updated in ${STALE_PR_DAYS}+ days: ${prSummary.stale
        .map((pr) => `#${pr.id}`)
        .join(', ')}.`
    );
  }

  const verdict =
    reasons.length > 0 ? 'NOT_READY' : risks.length > 0 ? 'READY_WITH_RISKS' : 'READY';
  return { verdict, reasons, risks };
}
