/**
 * Rovo action handlers.
 *
 * Handlers are created by `createActions(platform)` so unit tests can inject
 * a fake platform; src/index.js wires in the real one (src/platform.js).
 * Conventions (per Atlassian's Rovo action guidance):
 *   - handlers receive the action inputs as a plain payload object;
 *   - handlers return plain objects and NEVER throw — failures come back as
 *     `{ error: "..." }` and "not found" as `{ found: false, message }`.
 */
import { PlatformError } from './lib/errors.js';
import {
  ValidationError,
  validateProjectKey,
  validateQuery,
  validateSlug,
  validateVersionName,
} from './lib/validation.js';
import {
  shapeConfluenceResult,
  shapeJiraIssue,
  shapePullRequest,
  shapeVersion,
} from './lib/shaping.js';
import { assessPullRequests, classifyIssues } from './lib/readiness.js';
import { assembleBrief } from './lib/brief.js';

/** Cap on items returned to the agent per action (context + 5 MB limits). */
const MAX_ITEMS = 50;

function toErrorResult(err) {
  if (err instanceof ValidationError) return { error: err.message };
  if (err instanceof PlatformError) {
    const status = err.status ? ` (HTTP ${err.status})` : '';
    return { error: `${err.message}${status}. Please try again, or check that ShipBrief is installed with the required read permissions.` };
  }
  return { error: `Unexpected failure: ${err?.message ?? String(err)}` };
}

export function createActions(platform) {
  async function loadVersion(projectKey, versionName) {
    const raw = await platform.findVersion(projectKey, versionName);
    return raw ? shapeVersion(raw) : null;
  }

  async function loadIssues(projectKey, versionName) {
    const rawIssues = await platform.searchVersionIssues(projectKey, versionName);
    return rawIssues.map(shapeJiraIssue).filter(Boolean);
  }

  async function loadPullRequests(workspace, repository) {
    const rawPrs = await platform.listOpenPullRequests(workspace, repository);
    return rawPrs.map(shapePullRequest).filter(Boolean);
  }

  async function loadDecisionPages(query) {
    const rawPages = await platform.searchConfluencePages(query);
    return rawPages.map(shapeConfluenceResult).filter(Boolean);
  }

  /** Action: get-release-issues */
  async function getReleaseIssues(payload = {}) {
    try {
      const projectKey = validateProjectKey(payload.projectKey);
      const versionName = validateVersionName(payload.versionName);
      const version = await loadVersion(projectKey, versionName);
      if (!version) {
        return {
          found: false,
          message: `No version named "${versionName}" exists in project ${projectKey}. Check the exact version name in Jira and try again.`,
        };
      }
      const now = new Date();
      const issues = await loadIssues(projectKey, versionName);
      const summary = classifyIssues(issues, now);
      return {
        found: true,
        project: projectKey,
        version,
        progress: {
          total: summary.total,
          done: summary.doneCount,
          open: summary.openCount,
          completionPct: summary.completionPct,
        },
        blockers: summary.blockers,
        staleIssues: summary.stale,
        unassignedIssues: summary.unassigned,
        issues: issues.slice(0, MAX_ITEMS).map((i) => ({
          key: i.key,
          summary: i.summary,
          type: i.type,
          status: i.status,
          priority: i.priority,
          assignee: i.assignee,
        })),
        issuesTruncated: issues.length > MAX_ITEMS,
      };
    } catch (err) {
      return toErrorResult(err);
    }
  }

  /** Action: get-open-pull-requests */
  async function getOpenPullRequests(payload = {}) {
    try {
      const workspace = validateSlug(payload.workspace, 'workspace');
      const repository = validateSlug(payload.repository, 'repository');
      let pullRequests;
      try {
        pullRequests = await loadPullRequests(workspace, repository);
      } catch (err) {
        if (err instanceof PlatformError && (err.status === 404 || err.status === 403)) {
          return {
            found: false,
            message: `Could not read ${workspace}/${repository} from Bitbucket (HTTP ${err.status}). The repository may not exist, or ShipBrief may not be connected to that Bitbucket workspace.`,
          };
        }
        throw err;
      }
      const summary = assessPullRequests(pullRequests, new Date());
      return {
        found: true,
        workspace,
        repository,
        total: summary.total,
        approvedCount: summary.approvedCount,
        awaitingReview: summary.awaitingReview,
        stale: summary.stale,
        pullRequests: pullRequests.slice(0, MAX_ITEMS).map((pr) => ({
          id: pr.id,
          title: pr.title,
          author: pr.author,
          approvals: pr.approvals,
          commentCount: pr.commentCount,
          url: pr.url,
        })),
      };
    } catch (err) {
      return toErrorResult(err);
    }
  }

  /** Action: search-decision-pages */
  async function searchDecisionPages(payload = {}) {
    try {
      const query = validateQuery(payload.query);
      const pages = await loadDecisionPages(query);
      return {
        found: pages.length > 0,
        query,
        message:
          pages.length > 0
            ? undefined
            : `No Confluence pages matched "${query}". Try broader terms, for example the version name plus "release" or "go-live".`,
        pages: pages.map((p) => ({
          title: p.title,
          space: p.spaceName ?? p.spaceKey,
          lastModified: p.lastModified,
          path: p.path,
        })),
      };
    } catch (err) {
      return toErrorResult(err);
    }
  }

  /** Action: build-release-brief */
  async function buildReleaseBrief(payload = {}) {
    try {
      const projectKey = validateProjectKey(payload.projectKey);
      const versionName = validateVersionName(payload.versionName);
      const hasWorkspace = payload.bitbucketWorkspace != null && payload.bitbucketWorkspace !== '';
      const hasRepository = payload.bitbucketRepository != null && payload.bitbucketRepository !== '';
      if (hasWorkspace !== hasRepository) {
        return {
          error:
            'To include pull requests, provide both bitbucketWorkspace and bitbucketRepository. Leave both out for a Jira + Confluence brief.',
        };
      }
      const workspace = hasWorkspace ? validateSlug(payload.bitbucketWorkspace, 'workspace') : null;
      const repository = hasRepository ? validateSlug(payload.bitbucketRepository, 'repository') : null;
      const decisionQuery =
        payload.decisionQuery != null && payload.decisionQuery !== ''
          ? validateQuery(payload.decisionQuery)
          : `${versionName} release decision`;

      const version = await loadVersion(projectKey, versionName);
      if (!version) {
        return {
          found: false,
          message: `No version named "${versionName}" exists in project ${projectKey}. Check the exact version name in Jira and try again.`,
        };
      }

      const now = new Date();
      const issues = await loadIssues(projectKey, versionName);
      const issueSummary = classifyIssues(issues, now);

      // The PR section is optional: any Bitbucket failure degrades the
      // brief with an explicit note instead of failing the whole brief.
      let pullRequests = null;
      if (workspace && repository) {
        try {
          const prs = await loadPullRequests(workspace, repository);
          pullRequests = {
            available: true,
            summary: assessPullRequests(prs, now),
            items: prs,
          };
        } catch (err) {
          pullRequests = {
            available: false,
            note: `Pull request data unavailable for ${workspace}/${repository}: ${err.message}${
              err instanceof PlatformError && err.status ? ` (HTTP ${err.status})` : ''
            }. ShipBrief may not be connected to that Bitbucket workspace.`,
          };
        }
      }

      const decisionPages = await loadDecisionPages(decisionQuery);

      const brief = assembleBrief({
        projectKey,
        version,
        issues,
        issueSummary,
        pullRequests,
        decisionPages,
        now,
      });
      return { found: true, ...brief };
    } catch (err) {
      return toErrorResult(err);
    }
  }

  return {
    getReleaseIssues,
    getOpenPullRequests,
    searchDecisionPages,
    buildReleaseBrief,
  };
}
