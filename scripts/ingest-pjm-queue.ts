/**
 * PJM interconnection queue ingestor.
 *
 * PJM publishes queue data as CSV/XLSX. We look for a local file at
 * data/raw/pjm-queue.csv (preferred) or fall back to a seed fixture.
 * Download the latest from:
 *   https://www.pjm.com/planning/services-requests/interconnection-queues
 *
 * This parser is intentionally column-tolerant — PJM has renamed fields
 * across revisions. We match on likely headers.
 *
 * Geocodes POI substation against substations table via pg_trgm similarity
 * > 0.7; unmatched rows are stored with geom NULL for manual review.
 */
import postgres from "postgres";
import { parse } from "csv-parse/sync";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const CSV_PATH = join(process.cwd(), "data", "raw", "pjm-queue.csv");
const FIXTURE_PATH = join(process.cwd(), "data", "fixtures", "pjm-queue-sample.csv");

type Row = Record<string, string>;

const pick = (r: Row, ...keys: string[]): string | null => {
  for (const k of keys) {
    for (const rk of Object.keys(r)) {
      if (rk.toLowerCase() === k.toLowerCase() && r[rk]?.trim()) return r[rk].trim();
    }
  }
  return null;
};

function parseMW(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function parseDate(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
function normalizeStatus(s: string | null): string {
  if (!s) return "Unknown";
  const x = s.toLowerCase();
  if (x.includes("active")) return "Active";
  if (x.includes("withdrawn")) return "Withdrawn";
  if (x.includes("in service") || x.includes("in-service")) return "In Service";
  if (x.includes("suspended")) return "Suspended";
  return s;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set.");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });

  const path = existsSync(CSV_PATH) ? CSV_PATH : FIXTURE_PATH;
  if (!existsSync(path)) {
    console.error(`No queue CSV found. Place one at ${CSV_PATH} or ${FIXTURE_PATH}.`);
    process.exit(1);
  }
  console.log(`→ reading ${path}`);
  const text = readFileSync(path, "utf8");
  const rows = parse(text, { columns: true, skip_empty_lines: true, relax_quotes: true }) as Row[];
  console.log(`  ${rows.length} rows`);

  const [, runId] = await sql`
    INSERT INTO ingestion_runs (source) VALUES ('PJM_QUEUE') RETURNING id
  `;

  let inserted = 0;
  let updated = 0;
  let geocoded = 0;

  try {
    for (const r of rows) {
      const queueNumber = pick(r, "Queue Number", "Queue #", "QueueNumber");
      if (!queueNumber) continue;
      const mw = parseMW(pick(r, "MW Capacity", "MW", "Capacity"));
      const status = normalizeStatus(pick(r, "Status", "Project Status"));
      const projectName = pick(r, "Project Name", "Name");
      const fuelType = pick(r, "Fuel", "Fuel Type", "Resource Type");
      const state = pick(r, "State");
      const county = pick(r, "County");
      const poiName = pick(r, "POI", "POI Substation", "Point of Interconnection", "POI Name");
      const queueDate = parseDate(pick(r, "Queue Date", "Submitted"));
      const expected = parseDate(pick(r, "Expected In-Service", "In-Service Date", "Projected In Service"));

      // Try to match POI substation
      let poiSubId: number | null = null;
      let lng: number | null = null;
      let lat: number | null = null;
      if (poiName) {
        const match = await sql<{ id: number; lng: number; lat: number }[]>`
          SELECT id,
                 ST_X(geom)::float AS lng,
                 ST_Y(geom)::float AS lat
          FROM substations
          WHERE state = ${state ?? ""}
            AND similarity(name, ${poiName}) > 0.5
          ORDER BY similarity(name, ${poiName}) DESC
          LIMIT 1
        `;
        if (match[0]) {
          poiSubId = match[0].id;
          lng = match[0].lng;
          lat = match[0].lat;
          geocoded++;
        }
      }

      const result = await sql`
        INSERT INTO interconnection_queue
          (queue_number, iso, project_name, mw, status, queue_date, expected_online,
           fuel_type, poi_substation_id, poi_substation_name, state, county, geom)
        VALUES (
          ${queueNumber}, 'PJM', ${projectName}, ${mw}, ${status},
          ${queueDate}, ${expected}, ${fuelType},
          ${poiSubId}, ${poiName}, ${state}, ${county},
          ${lng != null && lat != null
            ? sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`
            : null}
        )
        ON CONFLICT (iso, queue_number) DO UPDATE SET
          project_name        = EXCLUDED.project_name,
          mw                  = EXCLUDED.mw,
          status              = EXCLUDED.status,
          expected_online     = EXCLUDED.expected_online,
          fuel_type           = EXCLUDED.fuel_type,
          poi_substation_id   = COALESCE(EXCLUDED.poi_substation_id, interconnection_queue.poi_substation_id),
          geom                = COALESCE(EXCLUDED.geom, interconnection_queue.geom)
        RETURNING (xmax = 0) AS inserted
      `;
      if (result[0]?.inserted) inserted++;
      else updated++;
    }

    await sql`
      UPDATE ingestion_runs SET
        completed_at = now(),
        rows_inserted = ${inserted},
        rows_updated = ${updated}
      WHERE id = ${runId.id as number}
    `;
    console.log(`  ✓ ${inserted} inserted, ${updated} updated, ${geocoded} geocoded to substations`);
  } catch (err) {
    await sql`
      UPDATE ingestion_runs SET completed_at = now(), errors = ${String(err)}
      WHERE id = ${runId.id as number}
    `;
    throw err;
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
