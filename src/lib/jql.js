/**
 * JQL construction. All values interpolated into JQL are quoted and escaped
 * here — this is the single place JQL strings are built.
 */

/** Escape a value for inclusion inside a double-quoted JQL string literal. */
export function escapeJqlValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** JQL returning every issue assigned to one fix version of one project. */
export function buildVersionIssuesJql({ projectKey, versionName }) {
  return (
    `project = "${escapeJqlValue(projectKey)}" ` +
    `AND fixVersion = "${escapeJqlValue(versionName)}" ` +
    'ORDER BY priority DESC, key ASC'
  );
}

/** Fields the brief needs from each issue — nothing more. */
export const ISSUE_FIELDS = [
  'summary',
  'status',
  'priority',
  'assignee',
  'issuetype',
  'created',
  'updated',
  'labels',
  'fixVersions',
];
