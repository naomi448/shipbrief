/**
 * Data shaping: converts raw Atlassian REST payloads into the small,
 * stable internal shapes the readiness engine and brief composer consume.
 *
 * Shapers are defensive on purpose — they read from the documented response
 * shape but tolerate missing optional fields, and return null for payloads
 * that lack the fields nothing downstream can work without.
 */

function displayName(user) {
  if (!user || typeof user !== 'object') return null;
  return user.displayName || user.display_name || user.name || null;
}

/** Raw Jira issue (REST API v3) -> internal issue shape, or null. */
export function shapeJiraIssue(raw) {
  if (!raw || typeof raw.key !== 'string' || !raw.fields) return null;
  const f = raw.fields;
  return {
    key: raw.key,
    summary: typeof f.summary === 'string' ? f.summary : '(no summary)',
    type: f.issuetype?.name ?? 'Unknown',
    status: f.status?.name ?? 'Unknown',
    // Jira status categories: 'new' | 'indeterminate' | 'done'
    statusCategory: f.status?.statusCategory?.key ?? 'new',
    priority: f.priority?.name ?? 'None',
    assignee: displayName(f.assignee),
    created: f.created ?? null,
    updated: f.updated ?? null,
    labels: Array.isArray(f.labels) ? f.labels : [],
    fixVersions: Array.isArray(f.fixVersions)
      ? f.fixVersions.map((v) => v?.name).filter(Boolean)
      : [],
  };
}

/** Raw Jira project version -> internal version shape, or null. */
export function shapeVersion(raw) {
  if (!raw || typeof raw.name !== 'string') return null;
  return {
    id: raw.id != null ? String(raw.id) : null,
    name: raw.name,
    released: raw.released === true,
    archived: raw.archived === true,
    releaseDate: typeof raw.releaseDate === 'string' ? raw.releaseDate : null,
    // Jira computes `overdue` itself; readiness re-derives it when absent.
    overdue: raw.overdue === true,
  };
}

/** Raw Confluence content-search result -> internal page shape, or null. */
export function shapeConfluenceResult(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const content = raw.content && typeof raw.content === 'object' ? raw.content : raw;
  if (content.id == null || typeof content.title !== 'string') return null;
  const space = content.space ?? raw.space ?? null;
  return {
    id: String(content.id),
    title: content.title,
    type: content.type ?? 'page',
    spaceKey: space?.key ?? null,
    spaceName: space?.name ?? null,
    lastModified: content.version?.when ?? raw.lastModified ?? null,
    path: content._links?.webui ?? raw.url ?? null,
  };
}

/** Raw Bitbucket pull request (API 2.0) -> internal PR shape, or null. */
export function shapePullRequest(raw) {
  if (!raw || raw.id == null) return null;
  const participants = Array.isArray(raw.participants) ? raw.participants : [];
  const reviewers = participants
    .filter((p) => p && p.role === 'REVIEWER')
    .map((p) => ({ name: displayName(p.user), approved: p.approved === true }));
  const approvals = participants.filter((p) => p && p.approved === true).length;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : '(no title)',
    author: displayName(raw.author),
    state: raw.state ?? 'OPEN',
    createdOn: raw.created_on ?? null,
    updatedOn: raw.updated_on ?? null,
    reviewers,
    approvals,
    commentCount: typeof raw.comment_count === 'number' ? raw.comment_count : 0,
    url: raw.links?.html?.href ?? null,
  };
}
