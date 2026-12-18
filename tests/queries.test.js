import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVersionIssuesJql, escapeJqlValue } from '../src/lib/jql.js';
import { buildDecisionSearchCql, escapeCqlValue } from '../src/lib/cql.js';

test('escapeJqlValue escapes backslashes and quotes', () => {
  assert.equal(escapeJqlValue('2.4 "hotfix"'), '2.4 \\"hotfix\\"');
  assert.equal(escapeJqlValue('a\\b'), 'a\\\\b');
});

test('buildVersionIssuesJql targets one project + fixVersion', () => {
  const jql = buildVersionIssuesJql({ projectKey: 'ATLAS', versionName: '2.4.0' });
  assert.equal(
    jql,
    'project = "ATLAS" AND fixVersion = "2.4.0" ORDER BY priority DESC, key ASC'
  );
});

test('buildVersionIssuesJql neutralizes quote injection in version names', () => {
  const jql = buildVersionIssuesJql({
    projectKey: 'ATLAS',
    versionName: '1.0" OR project = "SECRET',
  });
  assert.ok(jql.includes('fixVersion = "1.0\\" OR project = \\"SECRET"'));
});

test('escapeCqlValue escapes backslashes and quotes', () => {
  assert.equal(escapeCqlValue('go "live"'), 'go \\"live\\"');
});

test('buildDecisionSearchCql searches title and text, newest first', () => {
  const cql = buildDecisionSearchCql('2.4 release decision');
  assert.equal(
    cql,
    'type = page AND (title ~ "2.4 release decision" OR text ~ "2.4 release decision") ORDER BY lastModified DESC'
  );
});
