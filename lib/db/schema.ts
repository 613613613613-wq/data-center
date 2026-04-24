import {
  pgTable,
  serial,
  text,
  integer,
  real,
  jsonb,
  timestamp,
  date,
  boolean,
  index,
  uniqueIndex,
  customType
} from "drizzle-orm/pg-core";

// ─────────────────────────────────────────────────────────────────────────────
// Custom types — PostGIS geometry. Stored as raw GeoJSON in/out via SQL casts.
// ─────────────────────────────────────────────────────────────────────────────

const geometry = (srid = 4326) =>
  customType<{ data: string; driverData: string }>({
    dataType() {
      return `geometry(Geometry, ${srid})`;
    }
  });

const point = (srid = 4326) =>
  customType<{ data: string; driverData: string }>({
    dataType() {
      return `geometry(Point, ${srid})`;
    }
  });

const lineString = (srid = 4326) =>
  customType<{ data: string; driverData: string }>({
    dataType() {
      return `geometry(LineString, ${srid})`;
    }
  });

const polygon = (srid = 4326) =>
  customType<{ data: string; driverData: string }>({
    dataType() {
      return `geometry(Polygon, ${srid})`;
    }
  });

// ─────────────────────────────────────────────────────────────────────────────
// Substations
// ─────────────────────────────────────────────────────────────────────────────
export const substations = pgTable(
  "substations",
  {
    id: serial("id").primaryKey(),
    externalId: text("external_id").notNull(),
    source: text("source").notNull().default("HIFLD"),
    name: text("name").notNull(),
    owner: text("owner"),
    voltageKv: integer("voltage_kv"),
    state: text("state").notNull(),
    isoZone: text("iso_zone").default("PJM"),
    geom: point()("geom").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    sourceExternalUq: uniqueIndex("substations_source_external_uq").on(t.source, t.externalId),
    stateIdx: index("substations_state_idx").on(t.state),
    voltageIdx: index("substations_voltage_idx").on(t.voltageKv)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Transmission Lines
// ─────────────────────────────────────────────────────────────────────────────
export const transmissionLines = pgTable(
  "transmission_lines",
  {
    id: serial("id").primaryKey(),
    externalId: text("external_id").notNull(),
    source: text("source").notNull().default("HIFLD"),
    name: text("name"),
    owner: text("owner"),
    voltageKv: integer("voltage_kv"),
    state: text("state"),
    geom: lineString()("geom").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    sourceExternalUq: uniqueIndex("transmission_lines_source_external_uq").on(
      t.source,
      t.externalId
    ),
    voltageIdx: index("transmission_lines_voltage_idx").on(t.voltageKv)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Interconnection Queue
// ─────────────────────────────────────────────────────────────────────────────
export const interconnectionQueue = pgTable(
  "interconnection_queue",
  {
    id: serial("id").primaryKey(),
    queueNumber: text("queue_number").notNull(),
    iso: text("iso").notNull().default("PJM"),
    projectName: text("project_name"),
    mw: real("mw"),
    status: text("status"), // Active, Withdrawn, In Service, Suspended
    queueDate: date("queue_date"),
    expectedOnline: date("expected_online"),
    fuelType: text("fuel_type"),
    poiSubstationId: integer("poi_substation_id"),
    poiSubstationName: text("poi_substation_name"),
    state: text("state"),
    county: text("county"),
    geom: point()("geom"),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    isoQueueUq: uniqueIndex("queue_iso_queue_uq").on(t.iso, t.queueNumber),
    statusIdx: index("queue_status_idx").on(t.status),
    poiIdx: index("queue_poi_idx").on(t.poiSubstationId)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Real Estate Sites (parcels)
// ─────────────────────────────────────────────────────────────────────────────
export const realEstateSites = pgTable(
  "real_estate_sites",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city"),
    state: text("state").notNull(),
    county: text("county"),
    acres: real("acres"),
    price: real("price"),
    pricePerAcre: real("price_per_acre"),
    zoning: text("zoning"),
    listingUrl: text("listing_url"),
    brokerName: text("broker_name"),
    brokerPhone: text("broker_phone"),
    brokerEmail: text("broker_email"),
    source: text("source").notNull().default("DEMO"),
    isDemo: boolean("is_demo").notNull().default(false),
    notes: text("notes"),
    geom: point()("geom").notNull(),
    parcelGeom: polygon()("parcel_geom"),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    stateIdx: index("sites_state_idx").on(t.state),
    acresIdx: index("sites_acres_idx").on(t.acres),
    priceIdx: index("sites_price_idx").on(t.price)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Site Scores (computed, deterministic)
// ─────────────────────────────────────────────────────────────────────────────
export const siteScores = pgTable(
  "site_scores",
  {
    id: serial("id").primaryKey(),
    siteId: integer("site_id").notNull(),
    powerScore: real("power_score").notNull(),
    networkScore: real("network_score").notNull(),
    landScore: real("land_score").notNull(),
    riskScore: real("risk_score").notNull(),
    queueScore: real("queue_score").notNull().default(0),
    totalScore: real("total_score").notNull(),
    estimatedMwTier: integer("estimated_mw_tier").notNull(),
    confidenceLevel: text("confidence_level").notNull(),
    breakdown: jsonb("breakdown").notNull(),
    computedAt: timestamp("computed_at").notNull().defaultNow()
  },
  (t) => ({
    siteIdx: index("site_scores_site_idx").on(t.siteId),
    totalIdx: index("site_scores_total_idx").on(t.totalScore)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// AI Site Reports
// ─────────────────────────────────────────────────────────────────────────────
export const aiSiteReports = pgTable(
  "ai_site_reports",
  {
    id: serial("id").primaryKey(),
    siteId: integer("site_id").notNull(),
    model: text("model").notNull(),
    reportMd: text("report_md").notNull(),
    reasoningTrace: jsonb("reasoning_trace"),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    siteIdx: index("ai_reports_site_idx").on(t.siteId)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Satellite Analyses
// ─────────────────────────────────────────────────────────────────────────────
export const satelliteAnalyses = pgTable(
  "satellite_analyses",
  {
    id: serial("id").primaryKey(),
    siteId: integer("site_id").notNull(),
    slopePct: real("slope_pct"),
    elevationM: real("elevation_m"),
    landCover: text("land_cover"),
    vegetationIndex: real("vegetation_index"),
    imperviousnessPct: real("imperviousness_pct"),
    floodProximityM: real("flood_proximity_m"),
    imageryDate: date("imagery_date"),
    imageryThumbnailUrl: text("imagery_thumbnail_url"),
    raw: jsonb("raw"),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (t) => ({
    siteIdx: index("sat_site_idx").on(t.siteId)
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// Saved Searches
// ─────────────────────────────────────────────────────────────────────────────
export const savedSearches = pgTable("saved_searches", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().default("default"),
  name: text("name").notNull(),
  filters: jsonb("filters").notNull(),
  alertOnNew: boolean("alert_on_new").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow()
});

// ─────────────────────────────────────────────────────────────────────────────
// Agent Conversations
// ─────────────────────────────────────────────────────────────────────────────
export const agentConversations = pgTable("agent_conversations", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().default("default"),
  title: text("title"),
  messages: jsonb("messages").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow()
});

// ─────────────────────────────────────────────────────────────────────────────
// Ingestion Run Log
// ─────────────────────────────────────────────────────────────────────────────
export const ingestionRuns = pgTable("ingestion_runs", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  rowsInserted: integer("rows_inserted").notNull().default(0),
  rowsUpdated: integer("rows_updated").notNull().default(0),
  errors: text("errors")
});
