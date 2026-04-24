/**
 * Site query helpers (PostGIS queries + score computation).
 *
 * Every distance is computed with ST_Distance on geography so miles come out
 * correctly irrespective of projection. All queries are parameterized.
 */
import { sql as pg } from "./db";
import type { Filters, Site, ScoreBreakdown } from "./types";
import { scoreSite, tierFor } from "./scoring";
import { PJM_PEERING_METROS } from "./geo";

const MI_PER_M = 0.000621371;

type SiteRow = {
  id: number;
  name: string;
  city: string | null;
  state: string;
  county: string | null;
  acres: number | null;
  price: number | null;
  price_per_acre: number | null;
  zoning: string | null;
  broker_name: string | null;
  broker_phone: string | null;
  broker_email: string | null;
  source: string;
  is_demo: boolean;
  lng: number;
  lat: number;
  total_score: number | null;
};

function rowToSite(r: SiteRow): Site {
  return {
    id: r.id,
    name: r.name,
    city: r.city ?? undefined,
    state: r.state,
    county: r.county ?? undefined,
    acres: Number(r.acres ?? 0),
    price: r.price ?? undefined,
    pricePerAcre: r.price_per_acre ?? undefined,
    zoning: r.zoning ?? undefined,
    brokerName: r.broker_name ?? undefined,
    brokerPhone: r.broker_phone ?? undefined,
    brokerEmail: r.broker_email ?? undefined,
    source: r.source,
    isDemo: r.is_demo,
    lng: r.lng,
    lat: r.lat
  };
}

export async function listSites(filters: Filters): Promise<Site[]> {
  if (!pg) return [];
  const {
    states,
    minAcres,
    maxPrice,
    minScore,
    bbox
  } = filters;

  const rows = await pg<SiteRow[]>`
    SELECT s.id, s.name, s.city, s.state, s.county, s.acres, s.price,
           s.price_per_acre, s.zoning, s.broker_name, s.broker_phone,
           s.broker_email, s.source, s.is_demo,
           ST_X(s.geom)::float AS lng,
           ST_Y(s.geom)::float AS lat,
           sc.total_score
    FROM real_estate_sites s
    LEFT JOIN LATERAL (
      SELECT total_score FROM site_scores
      WHERE site_id = s.id ORDER BY computed_at DESC LIMIT 1
    ) sc ON true
    WHERE TRUE
      ${states?.length ? pg`AND s.state = ANY(${states})` : pg``}
      ${minAcres ? pg`AND s.acres >= ${minAcres}` : pg``}
      ${maxPrice ? pg`AND s.price <= ${maxPrice}` : pg``}
      ${minScore ? pg`AND sc.total_score >= ${minScore}` : pg``}
      ${bbox
        ? pg`AND ST_Intersects(s.geom, ST_MakeEnvelope(${bbox[0]}, ${bbox[1]}, ${bbox[2]}, ${bbox[3]}, 4326))`
        : pg``}
    ORDER BY sc.total_score DESC NULLS LAST, s.acres DESC NULLS LAST
    LIMIT 500
  `;

  return rows.map((r) => {
    const s = rowToSite(r);
    if (r.total_score != null) {
      (s as Site).score = { total: r.total_score, tier: tierFor(r.total_score) } as ScoreBreakdown;
    }
    return s;
  });
}

export async function getSite(id: number): Promise<Site | null> {
  if (!pg) return null;
  const rows = await pg<SiteRow[]>`
    SELECT s.id, s.name, s.city, s.state, s.county, s.acres, s.price,
           s.price_per_acre, s.zoning, s.broker_name, s.broker_phone,
           s.broker_email, s.source, s.is_demo,
           ST_X(s.geom)::float AS lng,
           ST_Y(s.geom)::float AS lat,
           NULL::float AS total_score
    FROM real_estate_sites s
    WHERE s.id = ${id}
  `;
  if (!rows[0]) return null;
  const s = rowToSite(rows[0]);
  const score = await pg<{ breakdown: ScoreBreakdown }[]>`
    SELECT breakdown FROM site_scores
    WHERE site_id = ${id} ORDER BY computed_at DESC LIMIT 1
  `;
  if (score[0]) s.score = score[0].breakdown;
  return s;
}

export type SiteContext = {
  substationMiles: number | null;
  substationVoltage: number | null;
  nearestSubstationName: string | null;
  transmissionMiles: number | null;
  highestVoltageKv: number | null;
  nearestPeeringMiles: number | null;
  queueDensityMw: number;
};

export async function siteContext(lat: number, lng: number): Promise<SiteContext> {
  if (!pg) {
    return {
      substationMiles: null,
      substationVoltage: null,
      nearestSubstationName: null,
      transmissionMiles: null,
      highestVoltageKv: null,
      nearestPeeringMiles: nearestPeeringMiles(lat, lng),
      queueDensityMw: 0
    };
  }
  const point = pg`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;

  const nearSub = await pg<{ name: string; kv: number | null; mi: number }[]>`
    SELECT name,
           voltage_kv AS kv,
           ST_Distance(geom::geography, ${point}) * ${MI_PER_M} AS mi
    FROM substations
    ORDER BY geom <-> ${point}::geometry
    LIMIT 1
  `;

  const nearLine = await pg<{ kv: number | null; mi: number }[]>`
    SELECT voltage_kv AS kv,
           ST_Distance(geom::geography, ${point}) * ${MI_PER_M} AS mi
    FROM transmission_lines
    ORDER BY geom <-> ${point}::geometry
    LIMIT 1
  `;

  const hv = await pg<{ kv: number | null }[]>`
    SELECT MAX(voltage_kv) AS kv
    FROM substations
    WHERE ST_DWithin(geom::geography, ${point}, 8046.72)
  `;

  const queue = await pg<{ mw: number | null }[]>`
    SELECT COALESCE(SUM(mw), 0)::float AS mw
    FROM interconnection_queue
    WHERE status = 'Active'
      AND geom IS NOT NULL
      AND ST_DWithin(geom::geography, ${point}, 8046.72)
  `;

  return {
    substationMiles: nearSub[0]?.mi ?? null,
    substationVoltage: nearSub[0]?.kv ?? null,
    nearestSubstationName: nearSub[0]?.name ?? null,
    transmissionMiles: nearLine[0]?.mi ?? null,
    highestVoltageKv: hv[0]?.kv ?? null,
    nearestPeeringMiles: nearestPeeringMiles(lat, lng),
    queueDensityMw: Number(queue[0]?.mw ?? 0)
  };
}

function nearestPeeringMiles(lat: number, lng: number): number {
  let best = Infinity;
  for (const p of PJM_PEERING_METROS) {
    const dLat = ((p.lat - lat) * Math.PI) / 180;
    const dLng = ((p.lng - lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat * Math.PI) / 180) *
        Math.cos((p.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    const mi = 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (mi < best) best = mi;
  }
  return Number(best.toFixed(1));
}

export async function computeAndStoreScore(siteId: number): Promise<ScoreBreakdown | null> {
  if (!pg) return null;
  const [site] = await pg<
    { id: number; lat: number; lng: number; acres: number | null; price_per_acre: number | null; zoning: string | null; broker_name: string | null }[]
  >`
    SELECT id, ST_Y(geom)::float AS lat, ST_X(geom)::float AS lng,
           acres, price_per_acre, zoning, broker_name
    FROM real_estate_sites WHERE id = ${siteId}
  `;
  if (!site) return null;

  const ctx = await siteContext(site.lat, site.lng);
  const breakdown = scoreSite({
    substationMiles: ctx.substationMiles,
    transmissionMiles: ctx.transmissionMiles,
    highestVoltageKv: ctx.highestVoltageKv,
    acres: site.acres,
    pricePerAcre: site.price_per_acre,
    zoning: site.zoning,
    nearestPeeringMiles: ctx.nearestPeeringMiles,
    queueDensityMw: ctx.queueDensityMw,
    queueStatus: ctx.queueDensityMw > 1500 ? "congested" : ctx.queueDensityMw > 500 ? "active-moving" : "cleared",
    knowFlood: false,
    knowZoning: Boolean(site.zoning),
    knowFiber: false,
    hasBrokerContact: Boolean(site.broker_name)
  });

  await pg`
    INSERT INTO site_scores
      (site_id, power_score, network_score, land_score, risk_score, queue_score,
       total_score, estimated_mw_tier, confidence_level, breakdown)
    VALUES (
      ${siteId},
      ${breakdown.power.points}, ${breakdown.network.points},
      ${breakdown.land.points},  ${breakdown.risk.points},
      ${breakdown.queue.points}, ${breakdown.total},
      ${breakdown.tier}, ${breakdown.confidence},
      ${JSON.stringify(breakdown)}::jsonb
    )
  `;
  return breakdown;
}
