import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyIssues, assessPullRequests } from '../src/lib/readiness.js';
import { assembleBrief, renderBriefMarkdown } from '../src/lib/brief.js';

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

function baseInput(overrides = {}) {
  const issues = [
    issue({ key: 'ATLAS-1', statusCategory: 'done', status: 'Done' }),
    issue({ key: 'ATLAS-2', priority: 'Highest', summary: 'Crash on checkout' }),
  ];
  return {
    projectKey: 'ATLAS',
    version: {
      id: '1',
      name: '2.4.0',
      released: false,
      archived: false,
      releaseDate: '2026-11-30',
      overdue: false,
    },
    issues,
    issueSummary: classifyIssues(issues, NOW),
    pullRequests: null,
    decisionPages: [
      {
        id: '9',
        title: '2.4 go / no-go',
        type: 'page',
        spaceKey: 'ENG',
        spaceName: 'Engineering',
        lastModified: '2026-11-19T08:00:00.000Z',
        path: '/spaces/ENG/pages/9',
      },
    ],
    now: NOW,
    ...overrides,
  };
}

test('assembleBrief produces the full structured brief with verdict', () => {
  const brief = assembleBrief(baseInput());
  assert.equal(brief.project, 'ATLAS');
  assert.equal(brief.version.name, '2.4.0');
  assert.equal(brief.verdict, 'NOT_READY');
  assert.equal(brief.blockers.length, 1);
  assert.equal(brief.blockers[0].key, 'ATLAS-2');
  assert.equal(brief.progress.done, 1);
  assert.equal(brief.openIssues.length, 1);
  assert.equal(brief.decisionPages[0].space, 'Engineering');
  assert.equal(brief.generatedAt, NOW.toISOString());
  assert.ok(brief.markdown.includes('NOT READY'));
});

test('assembleBrief omits the PR section when no repository was given', () => {
  const brief = assembleBrief(baseInput());
  assert.equal(brief.pullRequests.available, false);
  assert.equal(brief.pullRequests.note, null);
  assert.ok(!brief.markdown.includes('## Pull requests'));
});

test('assembleBrief includes PR risks when PR data is available', () => {
  const prs = [
    {
      id: 12,
      title: 'Add retries',
      author: 'Bima',
      state: 'OPEN',
      createdOn: '2026-11-18T10:00:00.000Z',
      updatedOn: '2026-11-20T10:00:00.000Z',
      reviewers: [],
      approvals: 0,
      commentCount: 0,
      url: null,
    },
  ];
  const brief = assembleBrief(
    baseInput({
      issues: [issue({ statusCategory: 'done', status: 'Done' })],
      issueSummary: classifyIssues(
        [issue({ statusCategory: 'done', status: 'Done' })],
        NOW
      ),
      pullRequests: { available: true, summary: assessPullRequests(prs, NOW), items: prs },
    })
  );
  assert.equal(brief.verdict, 'READY_WITH_RISKS');
  assert.equal(brief.pullRequests.total, 1);
  assert.equal(brief.pullRequests.awaitingReview.length, 1);
});

test('renderBriefMarkdown renders all sections deterministically', () => {
  const brief = assembleBrief(baseInput());
  const md = renderBriefMarkdown(brief);
  assert.ok(md.startsWith('# ShipBrief — ATLAS 2.4.0'));
  assert.ok(md.includes('## Open blockers'));
  assert.ok(md.includes('ATLAS-2 — Crash on checkout'));
  assert.ok(md.includes('## Decision pages'));
  assert.ok(md.includes('2.4 go / no-go (Engineering)'));
  assert.ok(md.includes('Target release date: 2026-11-30.'));
});

test('renderBriefMarkdown shows the overdue line for overdue versions', () => {
  const brief = assembleBrief(
    baseInput({
      version: {
        id: '1',
        name: '2.4.0',
        released: false,
        archived: false,
        releaseDate: '2026-11-15',
        overdue: false,
      },
    })
  );
  assert.ok(brief.markdown.includes('overdue'));
  assert.equal(brief.version.overdue, true);
});
