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
