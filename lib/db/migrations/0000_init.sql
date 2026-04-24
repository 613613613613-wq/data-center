-- PowerSite AI initial schema (PostGIS).
-- Apply with: npm run db:migrate

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Substations -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS substations (
  id              SERIAL PRIMARY KEY,
  external_id     TEXT NOT NULL,
  source          TEXT NOT NULL DEFAULT 'HIFLD',
  name            TEXT NOT NULL,
  owner           TEXT,
  voltage_kv      INTEGER,
  state           TEXT NOT NULL,
  iso_zone        TEXT DEFAULT 'PJM',
  geom            GEOMETRY(Point, 4326) NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS substations_source_external_uq ON substations(source, external_id);
CREATE INDEX IF NOT EXISTS substations_state_idx ON substations(state);
CREATE INDEX IF NOT EXISTS substations_voltage_idx ON substations(voltage_kv);
CREATE INDEX IF NOT EXISTS substations_geom_gix ON substations USING GIST (geom);
CREATE INDEX IF NOT EXISTS substations_name_trgm ON substations USING GIN (name gin_trgm_ops);

-- Transmission Lines ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS transmission_lines (
  id              SERIAL PRIMARY KEY,
  external_id     TEXT NOT NULL,
  source          TEXT NOT NULL DEFAULT 'HIFLD',
  name            TEXT,
  owner           TEXT,
  voltage_kv      INTEGER,
  state           TEXT,
  geom            GEOMETRY(LineString, 4326) NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS transmission_lines_source_external_uq ON transmission_lines(source, external_id);
CREATE INDEX IF NOT EXISTS transmission_lines_voltage_idx ON transmission_lines(voltage_kv);
CREATE INDEX IF NOT EXISTS transmission_lines_geom_gix ON transmission_lines USING GIST (geom);

-- Interconnection Queue -------------------------------------------------------
CREATE TABLE IF NOT EXISTS interconnection_queue (
  id                  SERIAL PRIMARY KEY,
  queue_number        TEXT NOT NULL,
  iso                 TEXT NOT NULL DEFAULT 'PJM',
  project_name        TEXT,
  mw                  REAL,
  status              TEXT,
  queue_date          DATE,
  expected_online     DATE,
  fuel_type           TEXT,
  poi_substation_id   INTEGER,
  poi_substation_name TEXT,
  state               TEXT,
  county              TEXT,
  geom                GEOMETRY(Point, 4326),
  created_at          TIMESTAMP NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS queue_iso_queue_uq ON interconnection_queue(iso, queue_number);
CREATE INDEX IF NOT EXISTS queue_status_idx ON interconnection_queue(status);
CREATE INDEX IF NOT EXISTS queue_poi_idx ON interconnection_queue(poi_substation_id);
CREATE INDEX IF NOT EXISTS queue_geom_gix ON interconnection_queue USING GIST (geom);

-- Real Estate Sites -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS real_estate_sites (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  address         TEXT,
  city            TEXT,
  state           TEXT NOT NULL,
  county          TEXT,
  acres           REAL,
  price           REAL,
  price_per_acre  REAL,
  zoning          TEXT,
  listing_url     TEXT,
  broker_name     TEXT,
  broker_phone    TEXT,
  broker_email    TEXT,
  source          TEXT NOT NULL DEFAULT 'DEMO',
  is_demo         BOOLEAN NOT NULL DEFAULT false,
  notes           TEXT,
  geom            GEOMETRY(Point, 4326) NOT NULL,
  parcel_geom     GEOMETRY(Polygon, 4326),
  created_at      TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sites_state_idx ON real_estate_sites(state);
CREATE INDEX IF NOT EXISTS sites_acres_idx ON real_estate_sites(acres);
CREATE INDEX IF NOT EXISTS sites_price_idx ON real_estate_sites(price);
CREATE INDEX IF NOT EXISTS sites_geom_gix ON real_estate_sites USING GIST (geom);

-- Site Scores -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS site_scores (
  id                SERIAL PRIMARY KEY,
  site_id           INTEGER NOT NULL,
  power_score       REAL NOT NULL,
  network_score     REAL NOT NULL,
  land_score        REAL NOT NULL,
  risk_score        REAL NOT NULL,
  queue_score       REAL NOT NULL DEFAULT 0,
  total_score       REAL NOT NULL,
  estimated_mw_tier INTEGER NOT NULL,
  confidence_level  TEXT NOT NULL,
  breakdown         JSONB NOT NULL,
  computed_at       TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_scores_site_idx ON site_scores(site_id);
CREATE INDEX IF NOT EXISTS site_scores_total_idx ON site_scores(total_score);

-- AI Site Reports -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_site_reports (
  id              SERIAL PRIMARY KEY,
  site_id         INTEGER NOT NULL,
  model           TEXT NOT NULL,
  report_md       TEXT NOT NULL,
  reasoning_trace JSONB,
  created_at      TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_reports_site_idx ON ai_site_reports(site_id);

-- Satellite Analyses ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS satellite_analyses (
  id                    SERIAL PRIMARY KEY,
  site_id               INTEGER NOT NULL,
  slope_pct             REAL,
  elevation_m           REAL,
  land_cover            TEXT,
  vegetation_index      REAL,
  imperviousness_pct    REAL,
  flood_proximity_m     REAL,
  imagery_date          DATE,
  imagery_thumbnail_url TEXT,
  raw                   JSONB,
  created_at            TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sat_site_idx ON satellite_analyses(site_id);

-- Saved Searches --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS saved_searches (
  id            SERIAL PRIMARY KEY,
  user_id       TEXT NOT NULL DEFAULT 'default',
  name          TEXT NOT NULL,
  filters       JSONB NOT NULL,
  alert_on_new  BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMP NOT NULL DEFAULT now()
);

-- Agent Conversations ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_conversations (
  id          SERIAL PRIMARY KEY,
  user_id     TEXT NOT NULL DEFAULT 'default',
  title       TEXT,
  messages    JSONB NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT now()
);

-- Ingestion Run Log -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id            SERIAL PRIMARY KEY,
  source        TEXT NOT NULL,
  started_at    TIMESTAMP NOT NULL DEFAULT now(),
  completed_at  TIMESTAMP,
  rows_inserted INTEGER NOT NULL DEFAULT 0,
  rows_updated  INTEGER NOT NULL DEFAULT 0,
  errors        TEXT
);
