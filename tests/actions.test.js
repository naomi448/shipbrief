import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActions } from '../src/actions.js';
import { PlatformError } from '../src/lib/errors.js';

const rawVersion = {
  id: 10042,
  name: '2.4.0',
  released: false,
  archived: false,
  releaseDate: '2026-11-30',
  overdue: false,
};

function rawIssue(key, fields = {}) {
  return {
    key,
    fields: {
      summary: `Summary of ${key}`,
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      priority: { name: 'Medium' },
      assignee: { displayName: 'Ana Dev' },
      issuetype: { name: 'Task' },
      created: '2026-11-10T10:00:00.000Z',
      updated: new Date().toISOString(),
      labels: [],
      fixVersions: [{ name: '2.4.0' }],
      ...fields,
    },
  };
}

function fakePlatform(overrides = {}) {
  return {
    async findVersion() {
      return rawVersion;
    },
    async searchVersionIssues() {
      return [rawIssue('ATLAS-1'), rawIssue('ATLAS-2')];
    },
    async searchConfluencePages() {
      return [
        {
          content: {
            id: '9',
            type: 'page',
            title: '2.4 go / no-go',
            space: { key: 'ENG', name: 'Engineering' },
            version: { when: '2026-11-19T08:00:00.000Z' },
            _links: { webui: '/spaces/ENG/pages/9' },
          },
        },
      ];
    },
    async listOpenPullRequests() {
      return [
        {
          id: 12,
          title: 'Add retries',
          state: 'OPEN',
          author: { display_name: 'Bima' },
          created_on: '2026-11-18T10:00:00+00:00',
          updated_on: new Date().toISOString(),
          comment_count: 0,
          participants: [],
          links: { html: { href: 'https://bitbucket.org/acme/billing/pull-requests/12' } },
        },
      ];
    },
    ...overrides,
  };
}

test('getReleaseIssues returns found:false for an unknown version', async () => {
  const actions = createActions(fakePlatform({ async findVersion() { return null; } }));
  const result = await actions.getReleaseIssues({ projectKey: 'ATLAS', versionName: '9.9' });
  assert.equal(result.found, false);
  assert.match(result.message, /No version named "9.9"/);
});

test('getReleaseIssues classifies blockers from raw Jira payloads', async () => {
  const actions = createActions(
    fakePlatform({
      async searchVersionIssues() {
        return [
          rawIssue('ATLAS-1', { priority: { name: 'Highest' } }),
          rawIssue('ATLAS-2', {
            status: { name: 'Done', statusCategory: { key: 'done' } },
          }),
        ];
      },
    })
  );
  const result = await actions.getReleaseIssues({ projectKey: 'atlas', versionName: '2.4.0' });
  assert.equal(result.found, true);
  assert.equal(result.project, 'ATLAS');
  assert.equal(result.blockers.length, 1);
  assert.equal(result.blockers[0].key, 'ATLAS-1');
  assert.equal(result.progress.completionPct, 50);
});

test('getReleaseIssues converts invalid input into an error result, never throws', async () => {
  const actions = createActions(fakePlatform());
  const result = await actions.getReleaseIssues({ projectKey: 'bad key!', versionName: '2.4.0' });
  assert.ok(result.error);
  assert.equal(result.found, undefined);
});

test('getReleaseIssues converts platform failures into an error result', async () => {
  const actions = createActions(
    fakePlatform({
      async findVersion() {
        throw new PlatformError('Jira versions request failed', 500);
      },
    })
  );
  const result = await actions.getReleaseIssues({ projectKey: 'ATLAS', versionName: '2.4.0' });
  assert.match(result.error, /HTTP 500/);
});

test('getOpenPullRequests summarizes approvals', async () => {
  const actions = createActions(fakePlatform());
  const result = await actions.getOpenPullRequests({
    workspace: 'acme',
    repository: 'billing',
  });
  assert.equal(result.found, true);
  assert.equal(result.total, 1);
  assert.equal(result.awaitingReview.length, 1);
});

test('getOpenPullRequests maps 404 to a friendly found:false', async () => {
  const actions = createActions(
    fakePlatform({
      async listOpenPullRequests() {
        throw new PlatformError('Bitbucket pull requests request failed', 404);
      },
    })
  );
  const result = await actions.getOpenPullRequests({ workspace: 'acme', repository: 'nope' });
  assert.equal(result.found, false);
  assert.match(result.message, /may not exist|not be connected/);
});

test('searchDecisionPages returns shaped pages', async () => {
  const actions = createActions(fakePlatform());
  const result = await actions.searchDecisionPages({ query: '2.4 release decision' });
  assert.equal(result.found, true);
  assert.equal(result.pages[0].title, '2.4 go / no-go');
  assert.equal(result.pages[0].space, 'Engineering');
});

test('searchDecisionPages reports an empty result set', async () => {
  const actions = createActions(
    fakePlatform({ async searchConfluencePages() { return []; } })
  );
  const result = await actions.searchDecisionPages({ query: 'nothing matches this' });
  assert.equal(result.found, false);
  assert.deepEqual(result.pages, []);
});

test('buildReleaseBrief assembles a verdict-bearing brief end to end', async () => {
  const actions = createActions(
    fakePlatform({
      async searchVersionIssues() {
        return [
          rawIssue('ATLAS-1', { priority: { name: 'Blocker' } }),
          rawIssue('ATLAS-2', {
            status: { name: 'Done', statusCategory: { key: 'done' } },
          }),
        ];
      },
    })
  );
  const result = await actions.buildReleaseBrief({
    projectKey: 'ATLAS',
    versionName: '2.4.0',
    bitbucketWorkspace: 'acme',
    bitbucketRepository: 'billing',
  });
  assert.equal(result.found, true);
  assert.equal(result.verdict, 'NOT_READY');
  assert.equal(result.pullRequests.available, true);
  assert.equal(result.pullRequests.awaitingReview.length, 1);
  assert.equal(result.decisionPages.length, 1);
  assert.ok(result.markdown.includes('ShipBrief'));
});

test('buildReleaseBrief requires workspace and repository together', async () => {
  const actions = createActions(fakePlatform());
  const result = await actions.buildReleaseBrief({
    projectKey: 'ATLAS',
    versionName: '2.4.0',
    bitbucketWorkspace: 'acme',
  });
  assert.ok(result.error);
});

test('buildReleaseBrief degrades the PR section when Bitbucket fails', async () => {
  const actions = createActions(
    fakePlatform({
      async listOpenPullRequests() {
        throw new PlatformError('Bitbucket pull requests request failed', 403);
      },
    })
  );
  const result = await actions.buildReleaseBrief({
    projectKey: 'ATLAS',
    versionName: '2.4.0',
    bitbucketWorkspace: 'acme',
    bitbucketRepository: 'billing',
  });
  assert.equal(result.found, true);
  assert.equal(result.pullRequests.available, false);
  assert.match(result.pullRequests.note, /HTTP 403/);
});

test('buildReleaseBrief returns found:false for an unknown version', async () => {
  const actions = createActions(fakePlatform({ async findVersion() { return null; } }));
  const result = await actions.buildReleaseBrief({ projectKey: 'ATLAS', versionName: '9.9' });
  assert.equal(result.found, false);
});
