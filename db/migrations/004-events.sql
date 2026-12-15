-- 004 · Coordination: idempotent command receipts, audit and outbox events, approval snapshots and notices.

CREATE TABLE command_receipt (
  membership_id text NOT NULL REFERENCES membership (id),
  idem_key      text NOT NULL CHECK (idem_key ~ '^[A-Za-z0-9_-]{1,128}$'),
  incident_id   text NOT NULL REFERENCES incident (id),
  kind          text NOT NULL,
  body_hash     text NOT NULL,
  receipt       jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (membership_id, idem_key)
);

-- Audit trail and outbox in one: each committed change appends exactly one row.
-- Rows carry no private values: no limits, no free text.
CREATE TABLE incident_event (
  id          text PRIMARY KEY,
  seq         serial UNIQUE,
  incident_id text NOT NULL REFERENCES incident (id),
  revision    integer NOT NULL,
  kind        text NOT NULL,
  actor_role  text NOT NULL,
  phase       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (incident_id, revision)
);

CREATE TABLE approval (
  id            serial PRIMARY KEY,
  incident_id   text NOT NULL REFERENCES incident (id),
  revision      integer NOT NULL,
  option_id     text NOT NULL,
  map_version   integer NOT NULL,
  affected      jsonb NOT NULL,
  approved_by   text NOT NULL REFERENCES membership (id),
  approved_at   timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz,
  FOREIGN KEY (incident_id, option_id) REFERENCES work_option (incident_id, id)
);

CREATE UNIQUE INDEX approval_one_active ON approval (incident_id) WHERE superseded_at IS NULL;

CREATE TABLE notice (
  id          serial PRIMARY KEY,
  incident_id text NOT NULL REFERENCES incident (id),
  unit_code   text NOT NULL,
  revision    integer NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('planned', 'changed', 'cancelled')),
  option_id   text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
