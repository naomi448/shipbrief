import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ValidationError,
  validateProjectKey,
  validateQuery,
  validateSlug,
  validateVersionName,
} from '../src/lib/validation.js';

test('validateProjectKey normalizes to uppercase', () => {
  assert.equal(validateProjectKey('atlas'), 'ATLAS');
  assert.equal(validateProjectKey('  Atlas_2 '), 'ATLAS_2');
});

test('validateProjectKey rejects bad keys', () => {
  for (const bad of ['', 'A', '1ABC', 'HAS SPACE', 'TOOLONGKEY1', 'AT-LAS', 42, null]) {
    assert.throws(() => validateProjectKey(bad), ValidationError, `expected throw for ${bad}`);
  }
});

test('validateVersionName trims and accepts typical names', () => {
  assert.equal(validateVersionName(' 2.4.0 '), '2.4.0');
  assert.equal(validateVersionName('2026-Q1 Release'), '2026-Q1 Release');
});

test('validateVersionName rejects empty and control characters', () => {
  assert.throws(() => validateVersionName(''), ValidationError);
  assert.throws(() => validateVersionName('2.4\n0'), ValidationError);
  assert.throws(() => validateVersionName('x'.repeat(101)), ValidationError);
});

test('validateSlug accepts Bitbucket-style slugs', () => {
  assert.equal(validateSlug('acme-platform', 'workspace'), 'acme-platform');
  assert.equal(validateSlug('billing_service.v2', 'repository'), 'billing_service.v2');
});

test('validateSlug rejects paths and spaces', () => {
  for (const bad of ['', 'a/b', 'has space', '-leading', 'a?b']) {
    assert.throws(() => validateSlug(bad, 'workspace'), ValidationError, `expected throw for ${bad}`);
  }
});

test('validateQuery enforces length bounds', () => {
  assert.equal(validateQuery(' release decision '), 'release decision');
  assert.throws(() => validateQuery('a'), ValidationError);
  assert.throws(() => validateQuery('x'.repeat(201)), ValidationError);
  assert.throws(() => validateQuery(''), ValidationError);
});
