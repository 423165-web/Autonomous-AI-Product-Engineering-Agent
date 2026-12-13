CREATE TABLE IF NOT EXISTS cases (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  requester_id text,
  analysis jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS case_messages (
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  position integer NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (case_id, position)
);

CREATE TABLE IF NOT EXISTS case_events (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('request_received', 'analysis_completed', 'classification_changed', 'human_review_decision')),
  summary text NOT NULL,
  actor_id text,
  actor_role text CHECK (actor_role IS NULL OR actor_role IN ('requester', 'product_manager', 'engineer')),
  created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS cases_updated_at_idx ON cases (updated_at DESC);
CREATE INDEX IF NOT EXISTS case_events_case_created_idx ON case_events (case_id, created_at);

-- Idempotent upgrades for databases created from earlier versions of this schema.
ALTER TABLE cases ADD COLUMN IF NOT EXISTS requester_id text;
ALTER TABLE case_events ADD COLUMN IF NOT EXISTS actor_id text;
ALTER TABLE case_events ADD COLUMN IF NOT EXISTS actor_role text;
ALTER TABLE case_events DROP CONSTRAINT IF EXISTS case_events_event_type_check;
ALTER TABLE case_events
  ADD CONSTRAINT case_events_event_type_check
  CHECK (event_type IN ('request_received', 'analysis_completed', 'classification_changed', 'human_review_decision'));
ALTER TABLE case_events DROP CONSTRAINT IF EXISTS case_events_actor_role_check;
ALTER TABLE case_events
  ADD CONSTRAINT case_events_actor_role_check
  CHECK (actor_role IS NULL OR actor_role IN ('requester', 'product_manager', 'engineer'));
