/**
 * Platform adapter — the ONLY file that imports @forge/api.
 *
 * Everything Atlassian-shaped lives behind these four functions so the rest
 * of the app (actions, readiness, brief) stays pure and unit-testable:
 *
 *   findVersion(projectKey, versionName)        -> raw version | null
 *   searchVersionIssues(projectKey, versionName)-> raw Jira issues[]
 *   searchConfluencePages(query)                -> raw search results[]
 *   listOpenPullRequests(workspace, repoSlug)   -> raw Bitbucket PRs[]
 *
 * Calls run as the app (asApp): Rovo actions execute outside a page context,
 * and read-only site data is what the brief needs. Failures throw
 * PlatformError with the HTTP status attached.
 */
import api, { route } from '@forge/api';
import { PlatformError } from './lib/errors.js';
import { ISSUE_FIELDS, buildVersionIssuesJql } from './lib/jql.js';
import { buildDecisionSearchCql } from './lib/cql.js';

const MAX_ISSUE_PAGES = 6; // up to 600 issues per version
const ISSUE_PAGE_SIZE = 100;
const CONFLUENCE_LIMIT = 10;

async function checkedJson(response, label) {
  if (!response.ok) {
    throw new PlatformError(`${label} request failed`, response.status);
  }
  return response.json();
}

export async function findVersion(projectKey, versionName) {
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/project/${projectKey}/versions`);
  const versions = await checkedJson(response, 'Jira versions');
  if (!Array.isArray(versions)) return null;
  const wanted = versionName.toLowerCase();
  return versions.find((v) => v?.name?.toLowerCase() === wanted) ?? null;
}

export async function searchVersionIssues(projectKey, versionName) {
  const jql = buildVersionIssuesJql({ projectKey, versionName });
  const issues = [];
  let nextPageToken = null;
  for (let page = 0; page < MAX_ISSUE_PAGES; page += 1) {
    const body = { jql, fields: ISSUE_FIELDS, maxResults: ISSUE_PAGE_SIZE };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await checkedJson(response, 'Jira issue search');
    if (Array.isArray(data.issues)) issues.push(...data.issues);
    if (data.isLast || !data.nextPageToken) break;
    nextPageToken = data.nextPageToken;
  }
  return issues;
}

export async function searchConfluencePages(query) {
  const cql = buildDecisionSearchCql(query);
  const response = await api
    .asApp()
    .requestConfluence(
      route`/wiki/rest/api/content/search?cql=${cql}&limit=${CONFLUENCE_LIMIT}&expand=space,version`
    );
  const data = await checkedJson(response, 'Confluence search');
  return Array.isArray(data.results) ? data.results : [];
}

export async function listOpenPullRequests(workspace, repoSlug) {
  // Bitbucket's scopes (read:pullrequest:bitbucket, read:repository:bitbucket)
  // are workspace scopes, and Forge forbids declaring them in the same app as
  // this app's Jira/Confluence site scopes (forge lint: "Workspace scopes can
  // not be used with site scopes"). They are therefore not declared in the
  // manifest, so no Bitbucket call can ever succeed from this installation.
  // Throw the exact failure the action layer already degrades on (403), so
  // the brief carries its explicit "PR data unavailable" note and the
  // standalone action answers found:false — the designed behaviour for an
  // unconnected workspace.
  throw new PlatformError(
    `Bitbucket is not connected to this installation of ShipBrief (${workspace}/${repoSlug} unreachable)`,
    403
  );
}
