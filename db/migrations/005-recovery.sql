-- 005 · Restoration: per-visit work state, household recovery votes with history, follow-ups.
-- Everything is keyed by the approval, so a later plan never inherits earlier answers.

CREATE TABLE work_log (
  approval_id integer NOT NULL REFERENCES approval (id),
  ordinal     integer NOT NULL CHECK (ordinal >= 0),
  state       text NOT NULL CHECK (state IN ('pending', 'started', 'restored', 'failed')),
  revision    integer NOT NULL,
  PRIMARY KEY (approval_id, ordinal)
);

CREATE TABLE work_history (
  id          serial PRIMARY KEY,
  approval_id integer NOT NULL REFERENCES approval (id),
  ordinal     integer NOT NULL,
  action      text NOT NULL CHECK (action IN ('start', 'restored', 'pause', 'complete')),
  revision    integer NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE recovery_vote (
  approval_id integer NOT NULL REFERENCES approval (id),
  unit_code   text NOT NULL,
  status      text NOT NULL CHECK (status IN ('restored', 'still_out')),
  revision    integer NOT NULL,
  PRIMARY KEY (approval_id, unit_code)
);

-- Append-only: a correction adds a row and never rewrites an earlier answer.
CREATE TABLE recovery_history (
  id          serial PRIMARY KEY,
  incident_id text NOT NULL REFERENCES incident (id),
  approval_id integer NOT NULL REFERENCES approval (id),
  unit_code   text NOT NULL,
  status      text NOT NULL CHECK (status IN ('restored', 'still_out')),
  revision    integer NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE follow_up (
  id              serial PRIMARY KEY,
  approval_id     integer NOT NULL REFERENCES approval (id),
  unit_code       text NOT NULL,
  opened_revision integer NOT NULL,
  resolved_revision integer
);

CREATE UNIQUE INDEX follow_up_one_open ON follow_up (approval_id, unit_code) WHERE resolved_revision IS NULL;
