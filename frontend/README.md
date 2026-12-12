# Resolve AI - Product & Engineering Agent

A Next.js sandbox for request intake, contextual questions, classification, saved case history, an audit trail, and optional OpenAI analysis.

## Run locally

1. Use Node.js 20.9 or newer.
2. Open a terminal in this `frontend` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env.local` if you want to use OpenAI, then set `OPENAI_API_KEY` and (optionally) `OPENAI_MODEL` in `.env.local`. Never commit `.env.local`.
5. Run `npm run dev` and open `http://localhost:3000`.

Without an API key, the app uses its deterministic sandbox workflow. With a valid key, the server sends the case conversation to the OpenAI Responses API and requests a schema-validated analysis. The browser never receives the API key.

## Case storage

Cases are saved as JSON files under `.local/cases/` and can be listed with `GET /api/cases` or fetched by ID with `GET /api/cases/{caseId}`. The storage is local to this development server; it is not a shared database and should be replaced with PostgreSQL or another durable store before deployment.

## Safety and current limits

- No company logs, databases, tickets, or source repositories are connected. Evidence in sandbox mode is sample data.
- The model is instructed not to claim it investigated unavailable systems.
- The app does not create tickets, pull requests, deploy code, or change production systems.
- There is no authentication or role-based access control yet. Keep the local server private and use only demo data.
- Model calls incur API usage when `OPENAI_API_KEY` is configured.
