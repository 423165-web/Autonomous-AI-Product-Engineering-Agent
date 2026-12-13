# Backend API

This folder contains the Express API, case workflow and storage, database adapter, Ollama provider, and authorized sandbox tool orchestration.

## Run

Run `npm install` and `npm run dev` from this folder. The API listens at `http://127.0.0.1:4000`.

## Configure Supabase PostgreSQL

1. In the Supabase project dashboard, open **Connect** and copy a PostgreSQL connection URI. This backend uses the PostgreSQL driver, so use the database URI and database password, not the Supabase anon or publishable API key.
2. For a local machine where the direct endpoint is unreachable over IPv4, select the **Session pooler** URI. Keep the URI's SSL mode enabled (usually `sslmode=require`).
3. Put the URI in `backend/.env.local` as `DATABASE_URL=...`. This file is ignored by Git. Do not paste the real URI into source files, GitHub, or chat.
4. From `backend/`, run `npm run db:setup`. The command creates the tables and indexes from `database/schema.sql`.
5. Restart the API and check `http://127.0.0.1:4000/api/db/status`. The UI should then report PostgreSQL connected.

If the database password is unknown, reset it in the Supabase dashboard's database settings, then use the new password in the copied URI. URL-encode reserved password characters. Without `DATABASE_URL`, cases continue to use `.local/cases/` JSON files; they are not automatically copied to PostgreSQL.


## Local role sign-in and human review

The demo backend accepts three environment-configured accounts: requester, product manager, and engineer. Put the following values in backend/.env.local (never in GitHub):

- AUTH_SESSION_SECRET: at least 32 random characters.
- DEMO_REQUESTER_USERNAME / DEMO_REQUESTER_PASSWORD
- DEMO_PRODUCT_MANAGER_USERNAME / DEMO_PRODUCT_MANAGER_PASSWORD
- DEMO_ENGINEER_USERNAME / DEMO_ENGINEER_PASSWORD

Use a different password of at least 12 characters for each role. In PowerShell, generate a session secret with:
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))

Restart the backend after editing backend/.env.local. Requesters can submit and see their own cases. Product managers can review requirement drafts. Engineers can review sandbox draft PRs. Review decisions and notes are stored with the case and attributed to the authenticated account in the audit history. Requesting changes requires a note.

After upgrading the schema, run npm run db:setup from backend/ so existing PostgreSQL projects gain the case-owner and audit-actor columns. The schema script is safe to re-run.

These local accounts are for the assignment demo. For deployment, replace this environment-account provider with an identity provider such as Supabase Auth or an OIDC service; do not use shared demo passwords in production.

Legacy cases created before role sign-in have no requester owner ID. Requesters will not see those records until an owner is assigned; reviewers can still see records that have a matching PRD or draft PR.


## Optional GitHub review-ticket integration

This integration creates a GitHub issue in one configured **private test repository**. It does not push a branch, open a pull request, merge code, or deploy. The endpoint rejects public repositories and targets only the single `GITHUB_TEST_REPOSITORY` value.

1. Create or choose a private test repository and enable Issues in its settings.
2. Create a fine-grained personal access token limited to that one repository. Grant **Issues: Read and write** and **Metadata: Read** only. Do not grant Contents or Pull requests permissions.
3. Put `GITHUB_TOKEN` and `GITHUB_TEST_REPOSITORY=owner/repository` in `backend/.env.local`. Never put the token in the frontend, source code, chat, or Git.
4. Restart the backend. An authenticated engineer must first approve a passing sandbox draft. Only then does the separate **Create GitHub review issue** button send the approved summary and test results to GitHub. The created issue URL is saved in the case audit history.

The GitHub API token is used only by the backend. If the API request fails, the case is not marked as integrated and the action can be retried.
