# Database layer

`schema.sql` defines the `cases`, `case_messages`, and `case_events` tables and their indexes. PostgreSQL access and schema setup run from the backend.

The database is optional. Without `DATABASE_URL`, the backend stores cases as JSON under `backend/.local/cases/`.

For Supabase, copy the PostgreSQL URI from the project dashboard's **Connect** panel into the ignored `backend/.env.local` file. Use the database password, not a Supabase API key. Choose the direct URI when your network supports it; if the direct endpoint cannot be reached over IPv4, use the **Session pooler** URI. Keep SSL enabled. Then run `npm run db:setup` from `backend/` and confirm `/api/db/status` reports `connected: true`.

Existing JSON case files are preserved and are not automatically migrated when PostgreSQL is enabled.
