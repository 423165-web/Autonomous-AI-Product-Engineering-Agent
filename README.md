# Autonomous AI Product Engineering Agent

See [docs/requirements-coverage.md](docs/requirements-coverage.md) for the assignment-by-assignment implementation status, evaluation command, and remaining integration gaps.

The repository separates the application into independent layers:

- `frontend/` — Next.js user interface.
- `backend/` — Express API, case workflow, local storage, database adapter, LLM/tool orchestration, and optional approval-gated GitHub Issues integration.
- `database/` — PostgreSQL schema.

## Run locally

1. Start the API in one terminal:
   `cd backend`, `npm install`, then `npm run dev`.
2. Start the UI in a second terminal:
   `cd frontend`, `npm ci`, then `npm run dev`.
3. Open `http://localhost:3000`. The UI sends API calls to `http://127.0.0.1:4000` by default.

Copy `backend/.env.example` to `backend/.env.local` for backend settings. Ollama must be installed and running separately. Model files are managed by Ollama outside this repository; the app uses the sandbox workflow until the configured model is available. PostgreSQL is optional; without `DATABASE_URL`, cases are saved under `backend/.local/`.
