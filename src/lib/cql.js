/**
 * CQL construction for Confluence decision-page search. All user terms are
 * quoted and escaped here — this is the single place CQL strings are built.
 */

/** Escape a value for inclusion inside a double-quoted CQL string literal. */
export function escapeCqlValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** CQL matching pages whose title or body mentions the search terms. */
export function buildDecisionSearchCql(query) {
  const q = escapeCqlValue(query);
  return `type = page AND (title ~ "${q}" OR text ~ "${q}") ORDER BY lastModified DESC`;
}
