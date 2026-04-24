/**
 * HIFLD ingestor — substations + transmission lines for PJM states.
 *
 * HIFLD uses ArcGIS REST FeatureServer endpoints. Each response caps at
 * ~2000 features; we paginate with resultOffset until exceeded.
 *
 * Run with: npm run db:seed:hifld
 */
import postgres from "postgres";
import { PJM_STATES } from "../lib/geo";

const SUBSTATIONS_URL =
  "https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Substations_1/FeatureServer/0/query";
const LINES_URL =
  "https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0/query";

type ArcGISFeature = {
  attributes: Record<string, unknown>;
  geometry: {
    x?: number;
    y?: number;
    paths?: number[][][];
    rings?: number[][][];
  };
};
type ArcGISPage = {
  features: ArcGISFeature[];
  exceededTransferLimit?: boolean;
};

const stateFilter = () => {
  const list = PJM_STATES.map((s) => `'${s}'`).join(",");
  return `STATE IN (${list})`;
};

async function fetchPage(url: string, where: string, offset: number): Promise<ArcGISPage> {
  const params = new URLSearchParams({
    where,
    outFields: "*",
    f: "json",
    outSR: "4326",
    resultOffset: String(offset),
    resultRecordCount: "2000"
  });
  const r = await fetch(`${url}?${params.toString()}`);
  if (!r.ok) throw new Error(`HIFLD ${r.status}: ${await r.text()}`);
  return (await r.json()) as ArcGISPage;
}

async function* paginate(url: string, where: string): AsyncGenerator<ArcGISFeature> {
  let offset = 0;
  while (true) {
    const page = await fetchPage(url, where, offset);
    for (const f of page.features) yield f;
    console.log(`    fetched ${offset + page.features.length} rows${page.exceededTransferLimit ? " (more)" : ""}`);
    if (!page.exceededTransferLimit || page.features.length === 0) return;
    offset += page.features.length;
  }
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s && s !== "NOT AVAILABLE" && s !== "UNKNOWN" ? s : null;
}

async function ingestSubstations(sql: postgres.Sql) {
  console.log("→ substations");
  let inserted = 0;
  let updated = 0;
  for await (const f of paginate(SUBSTATIONS_URL, stateFilter())) {
    const a = f.attributes as Record<string, unknown>;
    const x = f.geometry?.x;
    const y = f.geometry?.y;
    if (x == null || y == null) continue;
    const externalId = String(a.OBJECTID ?? a.ID ?? "");
    if (!externalId) continue;
    const result = await sql`
      INSERT INTO substations (external_id, source, name, owner, voltage_kv, state, iso_zone, geom)
      VALUES (
        ${externalId},
        'HIFLD',
        ${strOrNull(a.NAME) ?? "Unknown"},
        ${strOrNull(a.OWNER)},
        ${numOrNull(a.MAX_VOLT ?? a.VOLTAGE)},
        ${strOrNull(a.STATE) ?? ""},
        'PJM',
        ST_SetSRID(ST_MakePoint(${x}, ${y}), 4326)
      )
      ON CONFLICT (source, external_id) DO UPDATE SET
        name       = EXCLUDED.name,
        owner      = EXCLUDED.owner,
        voltage_kv = EXCLUDED.voltage_kv,
        state      = EXCLUDED.state,
        geom       = EXCLUDED.geom
      RETURNING (xmax = 0) AS inserted
    `;
    if (result[0]?.inserted) inserted++;
    else updated++;
  }
  console.log(`  ✓ substations: ${inserted} inserted, ${updated} updated`);
  return { inserted, updated };
}

function pathToLineWKT(path: number[][]): string {
  return `LINESTRING(${path.map(([x, y]) => `${x} ${y}`).join(",")})`;
}

async function ingestLines(sql: postgres.Sql) {
  console.log("→ transmission lines");
  let inserted = 0;
  let updated = 0;
  for await (const f of paginate(LINES_URL, stateFilter())) {
    const a = f.attributes as Record<string, unknown>;
    const paths = f.geometry?.paths;
    if (!paths || !paths.length) continue;
    const externalId = String(a.OBJECTID ?? a.ID ?? "");
    if (!externalId) continue;
    // Take longest path; skip multi-line rows.
    const longest = paths.reduce(
      (best, p) => (p.length > best.length ? p : best),
      paths[0]
    );
    if (longest.length < 2) continue;
    const wkt = pathToLineWKT(longest);
    const result = await sql`
      INSERT INTO transmission_lines (external_id, source, name, owner, voltage_kv, state, geom)
      VALUES (
        ${externalId},
        'HIFLD',
        ${strOrNull(a.NAME) ?? null},
        ${strOrNull(a.OWNER)},
        ${numOrNull(a.VOLTAGE)},
        ${strOrNull(a.STATE) ?? null},
        ST_GeomFromText(${wkt}, 4326)
      )
      ON CONFLICT (source, external_id) DO UPDATE SET
        name       = EXCLUDED.name,
        owner      = EXCLUDED.owner,
        voltage_kv = EXCLUDED.voltage_kv,
        state      = EXCLUDED.state,
        geom       = EXCLUDED.geom
      RETURNING (xmax = 0) AS inserted
    `;
    if (result[0]?.inserted) inserted++;
    else updated++;
  }
  console.log(`  ✓ lines: ${inserted} inserted, ${updated} updated`);
  return { inserted, updated };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set. Aborting.");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });

  const [, runId] = await sql`
    INSERT INTO ingestion_runs (source) VALUES ('HIFLD') RETURNING id
  `;

  try {
    const subs = await ingestSubstations(sql);
    const lines = await ingestLines(sql);
    const total = subs.inserted + lines.inserted;
    const upd = subs.updated + lines.updated;
    await sql`
      UPDATE ingestion_runs SET
        completed_at = now(),
        rows_inserted = ${total},
        rows_updated = ${upd}
      WHERE id = ${runId.id as number}
    `;
    console.log(`Done: ${total} inserted, ${upd} updated.`);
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
