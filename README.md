# Autonomous AI Product & Engineering Agent

An AI-assisted intake and case-management prototype that accepts natural-language problems, performs dynamic follow-up discovery, classifies requests, runs bounded sandbox investigation tools, preserves audit history, and requires human review before consequential actions.

## Assignment status

This repository contains a working local demonstration. It is not yet a production-ready or complete live implementation of every assignment requirement.

- Assignment coverage: [requirements-coverage.md](docs/requirements-coverage.md)
- Architecture: [architecture.md](docs/architecture.md)
- Decision log: [decision-log.md](docs/decision-log.md)
- Demo video script: [demo-video-script.md](docs/demo-video-script.md)

## Repository layout

- `frontend/` - Next.js 16 and React 19 role-based UI.
- `backend/` - Express API, Ollama integration, sandbox workflow, tool authorization, persistence, authentication, and optional GitHub review-ticket integration.
- `backend/sandbox-target/` - isolated collection-dashboard sample and real regression tests.
- `backend/src/lib/demo-app/` - seeded records, logs, compliance rules, and reproducible demo checks.
- `database/` - PostgreSQL schema and setup documentation.
- `docs/` - assignment coverage and engineering documentation.

## Implemented capabilities

- Persistent case conversations and classification history.
- Dynamic follow-up questions and product-discovery fields.
- Bug, feature, enhancement, configuration, duplicate, and insufficient-information classifications.
- Actor-attributed audit events and role-gated reviews.
- Read-only sandbox tools for records, logs, modules, policies, and historical knowledge.
- Isolated collection-dashboard reproduction and patch verification.
- Draft PR records generated only after passing sandbox tests.
- Signed, expiring role sessions and separate requester, product-manager, and engineer permissions.
- PostgreSQL or local JSON persistence.
- Optional GitHub issue creation restricted to an approved, private test repository.
- Five deterministic mandatory scenarios for repeatable evaluation.

## Run locally

### Prerequisites

- Node.js 20 or newer.
- npm.
- Optional Ollama installation for live local-model analysis.
- Optional PostgreSQL/Supabase database.
- Optional GitHub fine-grained token for a private test repository.

### 1. Configure the backend

```powershell
cd backend
Copy-Item .env.example .env.local
npm install
npm run db:setup
npm run dev
```

Set these values in `backend/.env.local`:

- `AUTH_SESSION_SECRET`: at least 32 characters.
- `DEMO_REQUESTER_USERNAME` and `DEMO_REQUESTER_PASSWORD`: 12 or more password characters.
- `DEMO_PRODUCT_MANAGER_USERNAME` and `DEMO_PRODUCT_MANAGER_PASSWORD`.
- `DEMO_ENGINEER_USERNAME` and `DEMO_ENGINEER_PASSWORD`.
- `DATABASE_URL`: optional PostgreSQL URI.
- `OLLAMA_BASE_URL` and `OLLAMA_MODEL`: optional Ollama settings.
- `GITHUB_TOKEN` and `GITHUB_TEST_REPOSITORY`: optional private-repository integration.

Generate a session secret in PowerShell:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Never commit `.env.local` or paste credentials into source control or issue descriptions.

### 2. Start the frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The frontend calls `http://127.0.0.1:4000` unless `NEXT_PUBLIC_API_BASE_URL` is configured.

### 3. Sign in

Use the three role accounts configured in `.env.local`.

- Requester: submit and follow cases.
- Product manager: review complete product-discovery drafts.
- Engineer: review passing sandbox draft PRs and create a GitHub review issue.
  
DEMO_REQUESTER_USERNAME=requester
DEMO_REQUESTER_PASSWORD=requester@1234
DEMO_PRODUCT_MANAGER_USERNAME=product-manager
DEMO_PRODUCT_MANAGER_PASSWORD=product-manager@1234
DEMO_ENGINEER_USERNAME=engineer
DEMO_ENGINEER_PASSWORD=engineer@1234

### 4. Run the demonstration

Use the five preset scenarios in the UI:

1. Incorrect collection-dashboard numbers.
2. Agent productivity requirement.
3. Calls blocked after 7 PM.
4. Conflicting stakeholder requirements.
5. Proposed fix whose tests fail.

For the dashboard bug, supply a date range and branch scope in follow-up text. The sandbox will reproduce the UTC/IST discrepancy, patch an isolated copy, run tests, and create a draft PR record for engineer review.

## Validation

From `backend/`:

```powershell
npm run typecheck
npm test
```

The test suite currently verifies tool authorization, deterministic sandbox evidence, the five mandatory scenario workflows, failed-fix escalation, passing and failing patches, GitHub write preconditions, role sessions, and API authentication middleware.

From `frontend/`:

```powershell
npm run lint
npm run build
```

The current validations pass locally. They are not evidence of live-model accuracy or live-system reliability.

## Data persistence

- With `DATABASE_URL`, cases, messages, and actor-attributed events are stored in PostgreSQL.
- Without `DATABASE_URL`, cases are stored as JSON files under `backend/.local/cases/`.
- The frontend stores the active UI state in browser storage for convenience.
- Enabling PostgreSQL later does not automatically migrate existing JSON cases.

## Safety boundary

Authorized tools currently operate only against:

- Seeded demo records and application logs.
- Registered demo modules.
- An isolated `.sandbox-runs/` copy of the collection-dashboard source.
- A configured private test repository for creating review issues.

The app does not query production APIs, change production code, write a live database, push branches, merge pull requests, or deploy. All such actions are intentionally blocked or left for human operation.

## Known limitations

- Ollama is optional and external to the repository.
- Ollama and deterministic fallback responses can differ; fallback behavior is not a trained or continuously evaluated model.
- Live logs, databases, source repositories, CI, ticket systems, and notifications are not connected.
- Engineering ticket creation for product requirements is not implemented.
- Ticket status polling, blocker detection, stakeholder follow-ups, resolution validation, and reopening are not implemented.
- Knowledge search is seeded; conflict and information-expiry policies are incomplete.
- Authentication uses demo environment accounts, not an identity provider.
- Deployment manifests and a checked-in demonstration video are not yet included.
- The AI evaluation suite is deterministic and does not yet measure real-model quality, latency, cost, or hallucination rates.

See [requirements-coverage.md](docs/requirements-coverage.md) for requirement-by-requirement detail and implementation priorities.
