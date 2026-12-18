/**
 * Input validation for action payloads.
 *
 * Action inputs come from an LLM conversation, so they are untrusted: they
 * are validated and normalized here before any of them is interpolated into
 * JQL, CQL, or a REST path. Every validator either returns a clean value or
 * throws a ValidationError with a user-facing message.
 */
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function requireString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`Missing or empty required input: ${label}.`);
  }
  return value.trim();
}

/** Jira project keys: 2-10 chars, letter first, then letters/digits/underscore. */
const PROJECT_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{1,9}$/;

export function validateProjectKey(value) {
  const key = requireString(value, 'projectKey');
  if (!PROJECT_KEY_PATTERN.test(key)) {
    throw new ValidationError(
      `"${key}" is not a valid Jira project key. Project keys look like "ATLAS" — 2 to 10 letters, digits, or underscores, starting with a letter.`
    );
  }
  return key.toUpperCase();
}

/** Jira fix version names are free text; keep them sane and single-purpose. */
export function validateVersionName(value) {
  const name = requireString(value, 'versionName');
  if (name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new ValidationError(
      'The version name is too long or contains control characters. Provide the exact fix version name as it appears in Jira, for example "2.4.0".'
    );
  }
  return name;
}

/** Bitbucket workspace and repository slugs. */
const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,61}$/;

export function validateSlug(value, label) {
  const slug = requireString(value, label);
  if (!SLUG_PATTERN.test(slug)) {
    throw new ValidationError(
      `"${slug}" is not a valid Bitbucket ${label}. Slugs contain only letters, digits, hyphens, underscores, and dots.`
    );
  }
  return slug;
}

/** Free-text Confluence search query. */
export function validateQuery(value) {
  const query = requireString(value, 'query');
  if (query.length < 2 || query.length > 200) {
    throw new ValidationError(
      'The search query must be between 2 and 200 characters. Try a few specific terms, for example "2.4 release decision".'
    );
  }
  return query;
}
