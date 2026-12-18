# ShipBrief — a Rovo release-readiness agent

**Codegeist 2026 entry** · Category: Apps for Software Teams · Bonus track: Best Agents (Rovo)

ShipBrief is a Forge app that adds a **Rovo agent** to Jira and Confluence.
Ask it *"Is version 2.4 of project ATLAS safe to ship?"* and it assembles one
brief from live data across two Atlassian products:

- **Jira** — every issue in the fix version, classified into open blockers
  (with owners), stale issues (no update in 7+ days), and unassigned work,
  plus completion progress;
- **Confluence** — the decision pages that match the release (go/no-go
  notes, rollout plans, risk acceptances).

The ship / no-ship verdict — `READY`, `READY WITH RISKS`, `NOT_READY`, or
`RELEASED` — is **computed deterministically in code** by the app's
readiness engine, not improvised by the language model. The agent presents
the verdict and its reasons; it is instructed never to override it.

ShipBrief is strictly **read-only**: it never modifies issues or pages.

## Actions

| Action | What it does |
|---|---|
| `build-release-brief` | The full brief + verdict for one fix version. An optional query steers the Confluence search. |
| `get-release-issues` | Just the Jira side: blockers, stale, unassigned, progress. |
| `search-decision-pages` | Confluence pages matching release-decision search terms. |

All actions use `actionVerb: GET` (read-only), so they also work when the
agent is invoked from Jira automation rules.

## Testing instructions (for judges)

1. Install ShipBrief from the provided installation link into a Jira +
   Confluence site (the app is a Rovo agent; Rovo must be enabled on the
   site).
2. Prepare any Jira project with a fix version that has a mix of done and
   open issues (a blocker-priority open issue makes the verdict
   `NOT READY`).
3. Open Rovo chat and pick the agent **ShipBrief**, or use a conversation
   starter, e.g. *"Is version 2.4 of project ATLAS safe to ship?"* —
   substitute your project key and version name.
4. Ask follow-ups: *"What is blocking it?"*, *"Which issues went stale?"*,
   *"What was decided about this release?"*

## Development

- `npm test` — 49 local unit tests (Node's built-in runner) covering input
  validation, JQL/CQL construction, payload shaping, the readiness engine,
  brief assembly, and the action handlers against a fake platform.
- All Atlassian access is isolated in `src/platform.js` (the only file
  importing `@forge/api`); everything else is pure, tested logic.
- Deploy/install steps live in **BUILD-STATUS.md**.

## Privacy & permissions

Read-only scopes only: `read:jira-work`, `search:confluence`, and
`read:confluence-content.summary`. (Bitbucket pull-request support was
dropped before submission: Forge forbids mixing Bitbucket workspace scopes
with Jira/Confluence site scopes.) No data leaves Atlassian, nothing is stored,
and no Forge LLM APIs are used (the agent runs on Rovo).
