import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shapeConfluenceResult,
  shapeJiraIssue,
  shapePullRequest,
  shapeVersion,
} from '../src/lib/shaping.js';

const rawIssue = {
  key: 'ATLAS-101',
  fields: {
    summary: 'Fix payment timeout',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'Highest' },
    assignee: { displayName: 'Ana Dev' },
    issuetype: { name: 'Bug' },
    created: '2026-11-01T09:00:00.000+0700',
    updated: '2026-11-20T09:00:00.000+0700',
    labels: ['payments'],
    fixVersions: [{ name: '2.4.0' }],
  },
};

test('shapeJiraIssue normalizes a full issue', () => {
  const shaped = shapeJiraIssue(rawIssue);
  assert.equal(shaped.key, 'ATLAS-101');
  assert.equal(shaped.statusCategory, 'indeterminate');
  assert.equal(shaped.priority, 'Highest');
  assert.equal(shaped.assignee, 'Ana Dev');
  assert.deepEqual(shaped.fixVersions, ['2.4.0']);
});

test('shapeJiraIssue tolerates unassigned issue and missing optional fields', () => {
  const shaped = shapeJiraIssue({
    key: 'ATLAS-102',
    fields: { summary: 'Tidy logs', assignee: null },
  });
  assert.equal(shaped.assignee, null);
  assert.equal(shaped.status, 'Unknown');
  assert.equal(shaped.statusCategory, 'new');
  assert.deepEqual(shaped.labels, []);
});

test('shapeJiraIssue returns null without key or fields', () => {
  assert.equal(shapeJiraIssue(null), null);
  assert.equal(shapeJiraIssue({ fields: {} }), null);
  assert.equal(shapeJiraIssue({ key: 'X-1' }), null);
});

test('shapeVersion normalizes version fields', () => {
  const v = shapeVersion({
    id: 10042,
    name: '2.4.0',
    released: false,
    archived: false,
    releaseDate: '2026-11-30',
    overdue: false,
  });
  assert.deepEqual(v, {
    id: '10042',
    name: '2.4.0',
    released: false,
    archived: false,
    releaseDate: '2026-11-30',
    overdue: false,
  });
  assert.equal(shapeVersion({ id: 1 }), null);
});

test('shapeConfluenceResult reads the search-result shape', () => {
  const page = shapeConfluenceResult({
    content: {
      id: '123456',
      type: 'page',
      title: '2.4 go / no-go decision',
      space: { key: 'ENG', name: 'Engineering' },
      version: { when: '2026-11-19T08:00:00.000Z' },
      _links: { webui: '/spaces/ENG/pages/123456' },
    },
  });
  assert.equal(page.title, '2.4 go / no-go decision');
  assert.equal(page.spaceKey, 'ENG');
  assert.equal(page.spaceName, 'Engineering');
  assert.equal(page.lastModified, '2026-11-19T08:00:00.000Z');
  assert.equal(page.path, '/spaces/ENG/pages/123456');
});

test('shapeConfluenceResult returns null for unusable payloads', () => {
  assert.equal(shapeConfluenceResult(null), null);
  assert.equal(shapeConfluenceResult({ content: { title: 'No id' } }), null);
});

test('shapePullRequest extracts reviewers and approval count', () => {
  const pr = shapePullRequest({
    id: 77,
    title: 'Add retry to checkout',
    state: 'OPEN',
    author: { display_name: 'Bima' },
    created_on: '2026-11-18T10:00:00+00:00',
    updated_on: '2026-11-20T10:00:00+00:00',
    comment_count: 3,
    participants: [
      { user: { display_name: 'Ana' }, role: 'REVIEWER', approved: true },
      { user: { display_name: 'Citra' }, role: 'REVIEWER', approved: false },
      { user: { display_name: 'Bima' }, role: 'PARTICIPANT', approved: false },
    ],
    links: { html: { href: 'https://bitbucket.org/acme/billing/pull-requests/77' } },
  });
  assert.equal(pr.author, 'Bima');
  assert.equal(pr.approvals, 1);
  assert.deepEqual(pr.reviewers, [
    { name: 'Ana', approved: true },
    { name: 'Citra', approved: false },
  ]);
  assert.equal(pr.commentCount, 3);
});

test('shapePullRequest returns null without an id', () => {
  assert.equal(shapePullRequest({ title: 'x' }), null);
  assert.equal(shapePullRequest(null), null);
});
