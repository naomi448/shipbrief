/**
 * Shared error types.
 *
 * PlatformError is raised only by src/platform.js (the single file that talks
 * to Atlassian). Action handlers catch it and convert it into a structured
 * `{ error }` result, because Rovo actions must never throw.
 */
export class PlatformError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'PlatformError';
    this.status = status;
  }
}
