CREATE TABLE IF NOT EXISTS cases (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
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
  event_type text NOT NULL CHECK (event_type IN ('request_received', 'analysis_completed', 'classification_changed')),
  summary text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS cases_updated_at_idx ON cases (updated_at DESC);
CREATE INDEX IF NOT EXISTS case_events_case_created_idx ON case_events (case_id, created_at);
