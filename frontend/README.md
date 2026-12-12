# Resolve AI - Product & Engineering Agent

A Next.js sandbox for request intake, contextual questions, classification, persisted case history, an audit trail, and local Ollama analysis.

## Run locally

Use Node.js 20.9 or newer. In this `frontend` folder, run `npm ci`.

## Run the local LLM

1. Install and start [Ollama for Windows](https://ollama.com/download/windows).
2. In PowerShell, download a tool-capable model: `ollama pull qwen3.5:4b`.
3. Keep Ollama running while using the app. Its local API defaults to `http://127.0.0.1:11434`.
4. Optional: set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in `.env.local`. The defaults are shown in `.env.example`.

No OpenAI API key or API credits are needed. If Ollama or its model is unavailable, the app falls back to sandbox analysis.

## Connect local PostgreSQL

PostgreSQL 18 is installed on this computer, but the server is currently stopped (nothing is listening on port 5432).

1. Start the PostgreSQL 18 service in Windows Services (`services.msc`). If Windows asks for administrator permission, start it yourself.
2. In pgAdmin, create a database named `autonomous_ai_agent`.
3. Copy `.env.example` to `.env.local` and set `DATABASE_URL` using the username and password you use for PostgreSQL, for example `postgresql://postgres:YOUR_PASSWORD@localhost:5432/autonomous_ai_agent`. Keep `.env.local` private; it is ignored by Git.
4. Run `npm run db:setup` to create the case, message, and audit-event tables.
5. Run `npm run dev` and open `http://localhost:3000`. The header and `GET /api/db/status` show whether PostgreSQL is connected.

If you use a hosted PostgreSQL service instead, use its connection string as provided. Do not paste passwords or connection strings into chat or commit them to GitHub.

## Storage behavior

When `DATABASE_URL` is set, cases and audit events are stored in PostgreSQL. When it is absent, the app uses local JSON files under `.local/cases/` as a fallback. If a URL is configured but PostgreSQL is unavailable, the app reports a database error instead of silently writing to a different store.

The schema is in `db/schema.sql`; `scripts/db-setup.mjs` applies it. Existing local JSON cases are not automatically imported into PostgreSQL.

## AI behavior and safety

- The server uses a local Ollama model for schema-validated decisions and two allow-listed, read-only tools for fixed dashboard and quiet-hours demo fixtures.
- No hosted LLM key is required. If Ollama is unavailable, the server uses deterministic sandbox analysis.
- Tool results are labeled as sample data. There are no company log, ticket, database, or source-code lookups in the LLM tool set.
- The app does not create tickets, pull requests, deployments, or production changes.
- Authentication and role-based access control are not implemented. Keep the local server private and use demo data.
