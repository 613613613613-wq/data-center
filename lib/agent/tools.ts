/**
 * Tool definitions exposed to the Claude orchestrator agent.
 * Each tool has a JSON-schema input and an executor function.
 *
 * IMPORTANT: every tool is read-only or idempotent; the agent cannot
 * mutate application state except through score recomputation.
 */
import { sql as pg } from "../db";
import { computeAndStoreScore, getSite, listSites, siteContext } from "../sites";
import { satelliteAnalyze } from "../earth-engine";
import { analyzeImagery } from "../gemini-imagery";
import { tierLabel } from "../scoring";

export type ToolSpec = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export const TOOLS: ToolSpec[] = [
  {
    name: "search_parcels",
    description:
      "Search real-estate parcels by filters. Returns up to 50 candidates ranked by score.",
    input_schema: {
      type: "object",
      properties: {
        states: { type: "array", items: { type: "string" } },
        min_acres: { type: "number" },
        max_price: { type: "number" },
        min_score: { type: "number" },
        min_voltage_kv: { type: "number" },
        max_miles_to_substation: { type: "number" }
      }
    }
  },
  {
    name: "lookup_substation",
    description: "Find a substation by name, state, or by the nearest point to given lat/lng.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        state: { type: "string" },
        lat: { type: "number" },
        lng: { type: "number" }
      }
    }
  },
  {
    name: "lookup_queue_activity",
    description:
      "Return recent interconnection queue activity near a substation, or within a radius of a point, including total active MW.",
    input_schema: {
      type: "object",
      properties: {
        substation_id: { type: "number" },
        lat: { type: "number" },
        lng: { type: "number" },
        radius_miles: { type: "number", default: 5 }
      }
    }
  },
  {
    name: "score_site",
    description: "Recompute the deterministic score for a parcel and return the breakdown.",
    input_schema: {
      type: "object",
      required: ["site_id"],
      properties: { site_id: { type: "number" } }
    }
  },
  {
    name: "fetch_satellite_analysis",
    description: "Call the Earth Engine worker for slope, elevation, land cover, flood proximity.",
    input_schema: {
      type: "object",
      required: ["site_id"],
      properties: { site_id: { type: "number" } }
    }
  },
  {
    name: "analyze_imagery",
    description: "Use multimodal Gemini to describe the satellite image of the site.",
    input_schema: {
      type: "object",
      required: ["site_id"],
      properties: { site_id: { type: "number" } }
    }
  },
  {
    name: "compare_sites",
    description: "Produce a side-by-side comparison matrix of 2-5 sites by score and key attributes.",
    input_schema: {
      type: "object",
      required: ["site_ids"],
      properties: {
        site_ids: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 5 }
      }
    }
  },
  {
    name: "generate_site_memo",
    description:
      "Return structured brief fields for a site: headline, power, site, network, risks, recommendation.",
    input_schema: {
      type: "object",
      required: ["site_id"],
      properties: { site_id: { type: "number" } }
    }
  }
];

// ─────────────────────────────────────────────────────────────────────────────
// Executors
// ─────────────────────────────────────────────────────────────────────────────

export async function runTool(name: string, input: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "search_parcels":       return searchParcels(input);
    case "lookup_substation":    return lookupSubstation(input);
    case "lookup_queue_activity":return lookupQueueActivity(input);
    case "score_site":           return scoreSiteTool(input);
    case "fetch_satellite_analysis": return fetchSatellite(input);
    case "analyze_imagery":      return analyzeImageryTool(input);
    case "compare_sites":        return compareSites(input);
    case "generate_site_memo":   return generateSiteMemo(input);
    default:                     throw new Error(`Unknown tool: ${name}`);
  }
}

async function searchParcels(i: Record<string, unknown>) {
  const sites = await listSites({
    states: Array.isArray(i.states) ? (i.states as string[]) : undefined,
    minAcres: typeof i.min_acres === "number" ? i.min_acres : undefined,
    maxPrice: typeof i.max_price === "number" ? i.max_price : undefined,
    minScore: typeof i.min_score === "number" ? i.min_score : undefined
  });
  return sites.slice(0, 50).map((s) => ({
    id: s.id,
    name: s.name,
    state: s.state,
    county: s.county,
    acres: s.acres,
    price: s.price,
    zoning: s.zoning,
    score: s.score?.total ?? null,
    tier: s.score?.tier ?? null
  }));
}

async function lookupSubstation(i: Record<string, unknown>) {
  if (!pg) return { error: "DB not configured" };
  if (typeof i.lat === "number" && typeof i.lng === "number") {
    const rows = await pg`
      SELECT id, name, state, voltage_kv,
             ST_X(geom)::float AS lng, ST_Y(geom)::float AS lat
      FROM substations
      ORDER BY geom <-> ST_SetSRID(ST_MakePoint(${i.lng as number}, ${i.lat as number}), 4326)
      LIMIT 5
    `;
    return rows;
  }
  const name = typeof i.name === "string" ? `%${i.name}%` : "%";
  const state = typeof i.state === "string" ? (i.state as string) : null;
  const rows = await pg`
    SELECT id, name, state, voltage_kv,
           ST_X(geom)::float AS lng, ST_Y(geom)::float AS lat
    FROM substations
    WHERE name ILIKE ${name}
      ${state ? pg`AND state = ${state}` : pg``}
    ORDER BY voltage_kv DESC NULLS LAST
    LIMIT 20
  `;
  return rows;
}

async function lookupQueueActivity(i: Record<string, unknown>) {
  if (!pg) return { error: "DB not configured" };
  const radiusMi = (i.radius_miles as number) ?? 5;
  const radiusM = radiusMi * 1609.34;

  if (typeof i.substation_id === "number") {
    const rows = await pg`
      SELECT q.queue_number, q.project_name, q.mw, q.status, q.fuel_type, q.state, q.county,
             q.queue_date, q.expected_online
      FROM interconnection_queue q
      WHERE q.poi_substation_id = ${i.substation_id as number}
      ORDER BY q.queue_date DESC NULLS LAST
      LIMIT 50
    `;
    const total = rows
      .filter((r: Record<string, unknown>) => r.status === "Active")
      .reduce((s: number, r: Record<string, unknown>) => s + Number(r.mw ?? 0), 0);
    return { active_total_mw: total, projects: rows };
  }
  if (typeof i.lat === "number" && typeof i.lng === "number") {
    const rows = await pg`
      SELECT q.queue_number, q.project_name, q.mw, q.status, q.fuel_type, q.state, q.county,
             ST_Distance(q.geom::geography,
                         ST_SetSRID(ST_MakePoint(${i.lng as number}, ${i.lat as number}), 4326)::geography) * 0.000621371 AS miles
      FROM interconnection_queue q
      WHERE q.geom IS NOT NULL
        AND ST_DWithin(q.geom::geography,
                       ST_SetSRID(ST_MakePoint(${i.lng as number}, ${i.lat as number}), 4326)::geography, ${radiusM})
      ORDER BY miles ASC
      LIMIT 50
    `;
    const total = rows
      .filter((r: Record<string, unknown>) => r.status === "Active")
      .reduce((s: number, r: Record<string, unknown>) => s + Number(r.mw ?? 0), 0);
    return { active_total_mw: total, projects: rows };
  }
  return { error: "Provide substation_id OR lat+lng." };
}

async function scoreSiteTool(i: Record<string, unknown>) {
  const id = Number(i.site_id);
  const b = await computeAndStoreScore(id);
  if (!b) return { error: "Site not found" };
  return { site_id: id, total: b.total, tier: b.tier, tier_label: tierLabel(b.tier), breakdown: b };
}

async function fetchSatellite(i: Record<string, unknown>) {
  const id = Number(i.site_id);
  const site = await getSite(id);
  if (!site) return { error: "Site not found" };
  const a = await satelliteAnalyze(id, site.lat, site.lng);
  return a;
}

async function analyzeImageryTool(i: Record<string, unknown>) {
  const id = Number(i.site_id);
  const site = await getSite(id);
  if (!site) return { error: "Site not found" };
  const sat = await satelliteAnalyze(id, site.lat, site.lng);
  const ctx = await siteContext(site.lat, site.lng);
  return await analyzeImagery(sat.imageryThumbnailUrl, {
    acres: site.acres,
    nearestSubstationName: ctx.nearestSubstationName ?? undefined,
    voltageKv: ctx.substationVoltage
  });
}

async function compareSites(i: Record<string, unknown>) {
  const ids = (i.site_ids as number[]).map((n) => Number(n));
  const sites = await Promise.all(ids.map((id) => getSite(id)));
  return sites
    .filter(Boolean)
    .map((s) => ({
      id: s!.id,
      name: s!.name,
      state: s!.state,
      acres: s!.acres,
      price: s!.price,
      zoning: s!.zoning,
      score: s!.score?.total ?? null,
      tier: s!.score?.tier ?? null,
      tier_label: s!.score?.tier != null ? tierLabel(s!.score.tier) : null
    }));
}

async function generateSiteMemo(i: Record<string, unknown>) {
  const id = Number(i.site_id);
  const site = await getSite(id);
  if (!site) return { error: "Site not found" };
  const ctx = await siteContext(site.lat, site.lng);
  return {
    headline: `${site.name} — ${site.acres} acres in ${site.county ?? site.state}, ${site.state}`,
    power: `Nearest substation: ${ctx.nearestSubstationName ?? "unknown"} at ${ctx.substationMiles?.toFixed(1) ?? "?"} mi (${ctx.substationVoltage ?? "?"} kV). Nearest transmission line: ${ctx.transmissionMiles?.toFixed(1) ?? "?"} mi. Highest nearby voltage (5 mi): ${ctx.highestVoltageKv ?? "?"} kV.`,
    site: `${site.acres ?? "?"} acres; zoning ${site.zoning ?? "unknown"}; price ${site.price ? `$${(site.price / 1e6).toFixed(1)}M` : "unlisted"}.`,
    network: `Nearest peering metro: ~${ctx.nearestPeeringMiles ?? "?"} mi.`,
    queue: `Active MW in queue within 5 mi: ${Math.round(ctx.queueDensityMw)}.`,
    broker: site.brokerName ? `${site.brokerName} — ${site.brokerPhone ?? ""}` : "No broker contact on file.",
    score: site.score?.total ?? null,
    tier: site.score?.tier ?? null
  };
}
