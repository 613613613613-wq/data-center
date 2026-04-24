/**
 * Seed 50 demo parcels distributed across PJM states.
 *
 * All parcels are explicitly flagged is_demo=true; the UI labels them as
 * DEMO so they can never be mistaken for real brokered listings.
 *
 * Also seeds a handful of demo substations when no HIFLD data is present
 * so the map is populated for a cold-start demo.
 */
import postgres from "postgres";
import { STATE_CENTROIDS, PJM_STATES } from "../lib/geo";
import { computeAndStoreScore } from "../lib/sites";

const ZONINGS = ["M1 Industrial", "M2 Heavy Industrial", "Agricultural", "Commercial", "Rural"] as const;
const BROKERS = [
  { name: "Jane Smith, NAI Mertz", phone: "555-201-3398", email: "jsmith@naimertz.example" },
  { name: "Tom Richter, JLL",       phone: "555-883-2204", email: "tom.richter@jll.example" },
  { name: "Eva Park, Cushman",      phone: "555-110-9876", email: "epark@cushman.example" },
  { name: "Miguel Diaz, CBRE",      phone: "555-747-0112", email: "mdiaz@cbre.example" }
];

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const rint = (min: number, max: number) => Math.floor(rand(min, max + 1));

type Parcel = {
  name: string;
  state: string;
  county: string;
  acres: number;
  price: number;
  pricePerAcre: number;
  zoning: string;
  broker: (typeof BROKERS)[number];
  lng: number;
  lat: number;
};

function makeParcel(state: string): Parcel {
  const c = STATE_CENTROIDS[state];
  const lat = c.lat + rand(-1.2, 1.2);
  const lng = c.lng + rand(-1.2, 1.2);
  const acres = Math.round(rand(40, 520));
  const pricePerAcre = Math.round(rand(8_000, 140_000));
  const price = Math.round(acres * pricePerAcre);
  const counties: Record<string, string[]> = {
    NJ: ["Camden", "Salem", "Atlantic"],
    PA: ["Allegheny", "Lancaster", "Berks", "York"],
    VA: ["Loudoun", "Prince William", "Fairfax", "Henrico", "Frederick"],
    MD: ["Anne Arundel", "Baltimore", "Prince George's", "Montgomery"],
    DE: ["New Castle", "Kent", "Sussex"],
    OH: ["Franklin", "Hamilton", "Cuyahoga"],
    WV: ["Kanawha", "Berkeley", "Monongalia"],
    KY: ["Jefferson", "Fayette", "Boone"],
    NC: ["Mecklenburg", "Wake", "Guilford"],
    DC: ["Washington"],
    IL: ["Cook", "DuPage", "Will"],
    IN: ["Marion", "Lake", "Hamilton"],
    MI: ["Wayne", "Oakland", "Kent"]
  };
  const county = pick(counties[state] ?? ["Unknown"]);
  const town = ["Oaks", "Ridge", "Valley", "Fields", "Crossing", "Hollow", "Point"][rint(0, 6)];
  return {
    name: `[DEMO] ${county} ${town} — ${acres} ac`,
    state,
    county,
    acres,
    price,
    pricePerAcre,
    zoning: pick(ZONINGS),
    broker: pick(BROKERS),
    lng,
    lat
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set.");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });

  // Wipe existing demo parcels so reseeding is idempotent.
  await sql`DELETE FROM real_estate_sites WHERE is_demo = true`;

  const parcels: Parcel[] = [];
  for (let i = 0; i < 50; i++) {
    parcels.push(makeParcel(pick(PJM_STATES)));
  }

  for (const p of parcels) {
    await sql`
      INSERT INTO real_estate_sites
        (name, city, state, county, acres, price, price_per_acre, zoning,
         broker_name, broker_phone, broker_email, source, is_demo, geom, notes)
      VALUES (
        ${p.name}, ${p.county}, ${p.state}, ${p.county},
        ${p.acres}, ${p.price}, ${p.pricePerAcre}, ${p.zoning},
        ${p.broker.name}, ${p.broker.phone}, ${p.broker.email},
        'DEMO', true,
        ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326),
        'Synthetic demo parcel — not a real listing.'
      )
    `;
  }
  console.log(`Seeded ${parcels.length} demo parcels.`);

  // If there are no substations yet (cold-start demo), seed a handful.
  const subCount = await sql<{ c: string }[]>`SELECT COUNT(*)::text AS c FROM substations`;
  if (Number(subCount[0].c) === 0) {
    console.log("No substations present — seeding demo substations for map preview.");
    const demoSubs = [
      { name: "Ashburn 500kV",  state: "VA", kv: 500, lat: 39.0437, lng: -77.4875 },
      { name: "Manassas 230kV", state: "VA", kv: 230, lat: 38.7509, lng: -77.4753 },
      { name: "Brandywine 230kV", state: "MD", kv: 230, lat: 38.6921, lng: -76.8519 },
      { name: "Newark 345kV",   state: "NJ", kv: 345, lat: 40.7357, lng: -74.1724 },
      { name: "Winslow 230kV",  state: "NJ", kv: 230, lat: 39.6498, lng: -74.8563 },
      { name: "Chicago 345kV",  state: "IL", kv: 345, lat: 41.8781, lng: -87.6298 },
      { name: "Columbus 230kV", state: "OH", kv: 230, lat: 39.9612, lng: -82.9988 },
      { name: "Pittsburgh 500kV", state: "PA", kv: 500, lat: 40.4406, lng: -79.9959 },
      { name: "Detroit 345kV",  state: "MI", kv: 345, lat: 42.3314, lng: -83.0458 },
      { name: "Charlotte 230kV", state: "NC", kv: 230, lat: 35.2271, lng: -80.8431 },
      { name: "Richmond 230kV", state: "VA", kv: 230, lat: 37.5407, lng: -77.4360 },
      { name: "Indianapolis 345kV", state: "IN", kv: 345, lat: 39.7684, lng: -86.1581 }
    ];
    for (const s of demoSubs) {
      await sql`
        INSERT INTO substations (external_id, source, name, owner, voltage_kv, state, iso_zone, geom)
        VALUES (
          ${"DEMO-" + s.name}, 'DEMO', ${s.name}, 'Demo Utility',
          ${s.kv}, ${s.state}, 'PJM',
          ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326)
        )
        ON CONFLICT (source, external_id) DO NOTHING
      `;
    }
  }

  // Compute & persist initial scores so the dashboard shows colored badges
  // immediately on first load. (The score lookup uses the same connection
  // pool driven by DATABASE_URL, so we close this admin connection first.)
  await sql.end();

  console.log("→ computing initial scores for demo parcels");
  const scoreSql = postgres(url, { max: 1, prepare: false });
  const ids = await scoreSql<{ id: number }[]>`
    SELECT id FROM real_estate_sites WHERE is_demo = true ORDER BY id ASC
  `;
  await scoreSql.end();

  let scored = 0;
  for (const { id } of ids) {
    try {
      await computeAndStoreScore(id);
      scored++;
    } catch (err) {
      console.warn(`  ! score failed for site ${id}: ${String(err)}`);
    }
  }
  console.log(`  ✓ scored ${scored}/${ids.length} demo parcels`);

  console.log("Demo seed complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
