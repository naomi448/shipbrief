import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessPullRequests,
  classifyIssues,
  computeVerdict,
  daysAgo,
  isVersionOverdue,
} from '../src/lib/readiness.js';

const NOW = new Date('2026-11-21T10:00:00.000Z');

function issue(overrides = {}) {
  return {
    key: 'ATLAS-1',
    summary: 'Something',
    type: 'Task',
    status: 'To Do',
    statusCategory: 'new',
    priority: 'Medium',
    assignee: 'Ana Dev',
    created: '2026-11-10T10:00:00.000Z',
    updated: '2026-11-20T10:00:00.000Z',
    labels: [],
    fixVersions: ['2.4.0'],
    ...overrides,
  };
}

function pr(overrides = {}) {
  return {
    id: 1,
    title: 'PR',
    author: 'Bima',
    state: 'OPEN',
    createdOn: '2026-11-18T10:00:00.000Z',
    updatedOn: '2026-11-20T10:00:00.000Z',
    reviewers: [{ name: 'Ana', approved: false }],
    approvals: 0,
    commentCount: 0,
    url: null,
    ...overrides,
  };
}

const baseVersion = {
  id: '1',
  name: '2.4.0',
  released: false,
  archived: false,
  releaseDate: '2026-11-30',
  overdue: false,
};

test('daysAgo computes whole days and tolerates bad input', () => {
  assert.equal(daysAgo('2026-11-14T10:00:00.000Z', NOW), 7);
  assert.equal(daysAgo('2026-11-21T09:00:00.000Z', NOW), 0);
  assert.equal(daysAgo(null, NOW), null);
  assert.equal(daysAgo('not-a-date', NOW), null);
});

test('classifyIssues splits done/open and computes completion', () => {
  const summary = classifyIssues(
    [
      issue({ key: 'A-1', statusCategory: 'done', status: 'Done' }),
      issue({ key: 'A-2' }),
      issue({ key: 'A-3' }),
      issue({ key: 'A-4', statusCategory: 'done', status: 'Done' }),
    ],
    NOW
  );
  assert.equal(summary.total, 4);
  assert.equal(summary.doneCount, 2);
  assert.equal(summary.openCount, 2);
  assert.equal(summary.completionPct, 50);
});

test('classifyIssues flags blockers, stale, and unassigned among open issues only', () => {
  const summary = classifyIssues(
    [
      issue({ key: 'A-1', priority: 'Highest' }),
      issue({ key: 'A-2', priority: 'Blocker', statusCategory: 'done', status: 'Done' }),
      issue({ key: 'A-3', updated: '2026-11-01T10:00:00.000Z' }),
      issue({ key: 'A-4', assignee: null }),
      issue({ key: 'A-5', priority: 'High', updated: '2026-11-21T09:00:00.000Z' }),
    ],
    NOW
  );
  assert.deepEqual(summary.blockers.map((b) => b.key), ['A-1']);
  assert.deepEqual(summary.stale.map((s) => s.key), ['A-3']);
  assert.deepEqual(summary.unassigned.map((u) => u.key), ['A-4']);
});

test('classifyIssues handles an empty version', () => {
  const summary = classifyIssues([], NOW);
  assert.equal(summary.total, 0);
  assert.equal(summary.completionPct, 100);
});

test('assessPullRequests flags unapproved and stale PRs', () => {
  const summary = assessPullRequests(
    [
      pr({ id: 1, approvals: 0 }),
      pr({ id: 2, approvals: 2 }),
      pr({ id: 3, approvals: 1, updatedOn: '2026-11-10T10:00:00.000Z' }),
    ],
    NOW
  );
  assert.equal(summary.total, 3);
  assert.equal(summary.approvedCount, 2);
  assert.deepEqual(summary.awaitingReview.map((p) => p.id), [1]);
  assert.deepEqual(summary.stale.map((p) => p.id), [3]);
});

test('isVersionOverdue uses the flag or the release date', () => {
  assert.equal(isVersionOverdue({ ...baseVersion, overdue: true }, NOW), true);
  assert.equal(isVersionOverdue({ ...baseVersion, releaseDate: '2026-11-20' }, NOW), true);
  assert.equal(isVersionOverdue({ ...baseVersion, releaseDate: '2026-11-21' }, NOW), false);
  assert.equal(isVersionOverdue({ ...baseVersion, released: true, releaseDate: '2026-11-01' }, NOW), false);
  assert.equal(isVersionOverdue({ ...baseVersion, releaseDate: null }, NOW), false);
});

test('computeVerdict: RELEASED short-circuits', () => {
  const result = computeVerdict({
    version: { ...baseVersion, released: true },
    issueSummary: classifyIssues([issue({ priority: 'Highest' })], NOW),
    prSummary: null,
    now: NOW,
  });
  assert.equal(result.verdict, 'RELEASED');
});

test('computeVerdict: open blocker means NOT_READY with the blocker named', () => {
  const result = computeVerdict({
    version: baseVersion,
    issueSummary: classifyIssues([issue({ key: 'ATLAS-9', priority: 'Highest' })], NOW),
    prSummary: null,
    now: NOW,
  });
  assert.equal(result.verdict, 'NOT_READY');
  assert.ok(result.reasons.some((r) => r.includes('ATLAS-9')));
});

test('computeVerdict: overdue version means NOT_READY', () => {
  const result = computeVerdict({
    version: { ...baseVersion, releaseDate: '2026-11-15' },
    issueSummary: classifyIssues([issue({ statusCategory: 'done', status: 'Done' })], NOW),
    prSummary: null,
    now: NOW,
  });
  assert.equal(result.verdict, 'NOT_READY');
  assert.ok(result.reasons.some((r) => r.includes('overdue')));
});

test('computeVerdict: risks without blockers means READY_WITH_RISKS', () => {
  const result = computeVerdict({
    version: baseVersion,
    issueSummary: classifyIssues(
      [issue({ key: 'ATLAS-2', updated: '2026-11-01T10:00:00.000Z' })],
      NOW
    ),
    prSummary: assessPullRequests([pr({ id: 5, approvals: 0 })], NOW),
    now: NOW,
  });
  assert.equal(result.verdict, 'READY_WITH_RISKS');
  assert.ok(result.risks.length >= 2);
});

test('computeVerdict: all done and approved means READY', () => {
  const result = computeVerdict({
    version: baseVersion,
    issueSummary: classifyIssues(
      [issue({ statusCategory: 'done', status: 'Done' })],
      NOW
    ),
    prSummary: assessPullRequests([pr({ approvals: 1 })], NOW),
    now: NOW,
  });
  assert.equal(result.verdict, 'READY');
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.risks, []);
});

test('computeVerdict: empty version is READY_WITH_RISKS with an explicit warning', () => {
  const result = computeVerdict({
    version: baseVersion,
    issueSummary: classifyIssues([], NOW),
    prSummary: null,
    now: NOW,
  });
  assert.equal(result.verdict, 'READY_WITH_RISKS');
  assert.ok(result.risks.some((r) => r.includes('No issues are assigned')));
});
