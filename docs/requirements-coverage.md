# Assignment requirements coverage

This matrix describes the current demo implementation. Partial means the behavior is demonstrated only against seeded sandbox data or still needs a human/external integration.

| Assignment area | Status | Current evidence / remaining work |
| --- | --- | --- |
| Natural-language intake, follow-up questions, remembering answers | Partial | Chat context is persisted. The local fallback now uses requester messages only and drops answered dashboard/product discovery questions. The Ollama path is dynamically prompted but still depends on a separately running local model. |
| Classification and reclassification | Partial | The app classifies the five demo scenarios and records classification changes. Evaluation remains limited to the included cases. |
| Bug investigation and safe resolution | Partial | Authorized tools inspect seeded records, logs, demo modules, and reproduce a bug or failed check. The verified patch path operates on seeded sandbox fixtures; it does not modify a live repository or create a GitHub PR. A separate approval-gated GitHub Issues integration can create review tickets in one configured private test repository. |
| Product requirement management | Partial | Structured discovery tracks affected users, workflow, baseline, success metrics, alternatives, dependencies, edge cases, and acceptance criteria. Missing fields stay open; product manager approval is gated until all eight have input. Engineering ticket creation remains unimplemented. |
| Ownership and follow-up | Partial | Cases and audit events persist in PostgreSQL or local JSON. An approval-gated GitHub Issues adapter can create review tickets in one configured private test repository. Live repository credentials are not configured here; blocker alerts, stakeholder notifications, resolution validation, and reopening remain unimplemented. |
| Knowledge and continuous learning | Partial | Searches a seeded demo knowledge base. Live documentation, historical PRDs, feedback capture, and conflict/expiry management are not connected. |
| Context, state, tools, and human oversight | Partial | Signed local role sessions protect cases. Requesters see their own cases, product managers review requirement drafts, and engineers review draft PRs. Approvals/changes are actor-attributed in audit history. Production identity provider integration, multi-user account management, and production mutations remain out of scope. |
| Mandatory scenario 1: ambiguous bug | Implemented in sandbox | Follow-up gathers date and branch; authorized tools inspect evidence and reproduce the UTC/IST mismatch, prepare an isolated code patch, run baseline and patched tests, and create a local draft PR record for engineer review. No production change or GitHub PR is made. |
| Mandatory scenario 2: ambiguous requirement | Implemented in sandbox | Seeded knowledge lookup and open discovery questions; answered workflow/baseline/target details close the questions. |
| Mandatory scenario 3: initial classification may be wrong | Implemented in sandbox | Quiet-hours case is classified as configuration/operations and checked against the seeded compliance rule. |
| Mandatory scenario 4: conflicting information | Partial | Both statements remain in the conversation and the app asks for a decision owner. Separate authenticated stakeholder submissions and an approval record are not available. |
| Mandatory scenario 5: autonomous fix fails tests | Implemented in sandbox | Seeded regression check fails safely and the workflow escalates with evidence. |
| Deployable app, setup, architecture, evaluation, demo, limitations | Partial | Local setup and architecture docs exist; a repeatable evaluation command and this coverage matrix are included. Deployment, a recorded demo video, and live integrations remain to be supplied. |

## Running the evaluation

From the backend directory, run npm run typecheck and npm test. The tests exercise tool authorization and the five mandatory scenarios against deterministic seeded data. They do not measure real-model accuracy, production-system behavior, or external integration reliability.

## Known limitations

- Ollama is optional and must be installed and running locally with a compatible model; sandbox mode is the deterministic fallback.
- All investigation tools target seeded demo data. They do not query a live business system.
- No production changes, external GitHub pull requests, production identity provider, or stakeholder notifications are wired up. GitHub issue creation is implemented but not live until a private test repository and repository-scoped token are configured. It requires prior engineer approval plus a separate explicit action.
- PostgreSQL persistence stores the case conversation and audit history, but database availability and credentials are environment-specific.
