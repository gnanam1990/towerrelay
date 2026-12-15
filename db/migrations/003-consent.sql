-- 003 · Consent: private continuous-outage limits and exact entry grants.
-- Limits are readable only by their owner and the planner. Grants bind unit, service,
-- crew and an exact entry interval; any change to those fields needs a new grant.

CREATE TABLE limit_record (
  incident_id text NOT NULL REFERENCES incident (id),
  unit_code   text NOT NULL,
  minutes     integer NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
  changed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (incident_id, unit_code)
);

CREATE TABLE limit_history (
  id          serial PRIMARY KEY,
  incident_id text NOT NULL REFERENCES incident (id),
  unit_code   text NOT NULL,
  minutes     integer CHECK (minutes BETWEEN 1 AND 1440),
  changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE access_grant (
  incident_id text NOT NULL REFERENCES incident (id),
  ref         text NOT NULL CHECK (ref ~ '^[A-Za-z0-9_-]{1,64}$'),
  unit_code   text NOT NULL,
  service     text NOT NULL,
  crew        text NOT NULL,
  start_min   integer NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min     integer NOT NULL CHECK (end_min > start_min AND end_min <= 1440),
  scope_hash  text NOT NULL,
  status      text NOT NULL CHECK (status IN ('requested', 'granted', 'withdrawn')),
  expires_at  timestamptz,
  changed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (incident_id, ref)
);
