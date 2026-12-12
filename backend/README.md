# Backend API

This folder contains the Express API, case workflow and storage, database adapter, Ollama provider, and authorized sandbox tool orchestration.

Run `npm install` and `npm run dev` from this folder. The API listens at `http://localhost:4000`.

Copy `.env.example` to `.env.local` for backend-only configuration. Ollama model files are managed by Ollama outside this repository. PostgreSQL is optional; without `DATABASE_URL`, cases use `.local/cases/`.
