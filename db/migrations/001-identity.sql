-- 001 · Identity: organizations, buildings, units, memberships, invites and sessions.
-- Every record is scoped by building. Tokens are stored only as SHA-256 hashes.

CREATE TABLE organization (
  id   text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE building (
  id        text PRIMARY KEY,
  org_id    text NOT NULL REFERENCES organization (id),
  name      text NOT NULL,
  zone      text NOT NULL,
  synthetic boolean NOT NULL DEFAULT true
);

CREATE TABLE unit (
  building_id text NOT NULL REFERENCES building (id),
  code        text NOT NULL,
  floor       integer NOT NULL CHECK (floor > 0),
  position    text NOT NULL,
  PRIMARY KEY (building_id, code)
);

CREATE TABLE membership (
  id          text PRIMARY KEY,
  building_id text NOT NULL REFERENCES building (id),
  role        text NOT NULL CHECK (role IN ('manager', 'resident', 'crew')),
  unit_code   text,
  crew        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  FOREIGN KEY (building_id, unit_code) REFERENCES unit (building_id, code),
  CHECK ((role = 'resident') = (unit_code IS NOT NULL)),
  CHECK ((role = 'crew') = (crew IS NOT NULL))
);

CREATE TABLE invite (
  token_hash    text PRIMARY KEY,
  membership_id text NOT NULL REFERENCES membership (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz
);

CREATE TABLE session (
  token_hash    text PRIMARY KEY,
  membership_id text NOT NULL REFERENCES membership (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);

CREATE INDEX session_membership ON session (membership_id);
