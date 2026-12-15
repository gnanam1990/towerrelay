-- 002 · Incidents: verified service maps, incidents, private reports and immutable work options.

CREATE TABLE service_map (
  building_id text NOT NULL REFERENCES building (id),
  service     text NOT NULL,
  map_version integer NOT NULL CHECK (map_version > 0),
  verified_by text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (building_id, service, map_version)
);

-- One row per unit per dependency group. A frozen map version is never edited; a change is a new version.
CREATE TABLE service_edge (
  building_id text NOT NULL,
  service     text NOT NULL,
  map_version integer NOT NULL,
  grp         text NOT NULL,
  unit_code   text NOT NULL,
  PRIMARY KEY (building_id, service, map_version, grp, unit_code),
  FOREIGN KEY (building_id, service, map_version) REFERENCES service_map (building_id, service, map_version),
  FOREIGN KEY (building_id, unit_code) REFERENCES unit (building_id, code)
);

CREATE TABLE incident (
  id                text PRIMARY KEY,
  building_id       text NOT NULL REFERENCES building (id),
  service           text NOT NULL,
  title             text NOT NULL,
  map_version       integer NOT NULL,
  crew              text NOT NULL,
  local_date        date NOT NULL,
  phase             text NOT NULL CHECK (phase IN ('Draft', 'Review', 'Blocked', 'Approved', 'Working', 'Paused', 'Verifying', 'Closed')),
  revision          integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (building_id, service, map_version) REFERENCES service_map (building_id, service, map_version)
);

CREATE TABLE report (
  id          text PRIMARY KEY,
  building_id text NOT NULL REFERENCES building (id),
  author_unit text NOT NULL,
  service     text NOT NULL,
  category    text NOT NULL CHECK (category IN ('no_water', 'low_pressure', 'discoloured', 'other')),
  reported_at timestamptz NOT NULL DEFAULT now(),
  incident_id text REFERENCES incident (id),
  linked_at   timestamptz,
  detached_at timestamptz,
  FOREIGN KEY (building_id, author_unit) REFERENCES unit (building_id, code)
);

-- Every link and detach is kept, so relinking a report never erases where it was before.
CREATE TABLE report_link_event (
  id          serial PRIMARY KEY,
  report_id   text NOT NULL REFERENCES report (id),
  incident_id text NOT NULL REFERENCES incident (id),
  action      text NOT NULL CHECK (action IN ('linked', 'detached')),
  at          timestamptz NOT NULL DEFAULT now()
);

-- Options are immutable once registered. A revised option is a new id.
CREATE TABLE work_option (
  incident_id     text NOT NULL REFERENCES incident (id),
  id              text NOT NULL CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  technician      text NOT NULL REFERENCES membership (id),
  grp             text NOT NULL,
  map_version     integer NOT NULL,
  windows         jsonb NOT NULL,
  verified_return boolean NOT NULL,
  entries         jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (incident_id, id)
);
