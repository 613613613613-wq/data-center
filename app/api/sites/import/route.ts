/**
 * CSV bulk import for broker listings.
 * Requires x-admin-key header matching ADMIN_API_KEY.
 *
 * Accepts CSV with columns: name,address,city,state,county,acres,price,
 *   zoning,broker_name,broker_phone,broker_email,listing_url,lng,lat
 */
import { NextRequest, NextResponse } from "next/server";
import { sql as pg } from "@/lib/db";
import { parse } from "csv-parse/sync";

export const dynamic = "force-dynamic";

type Row = Record<string, string>;

export async function POST(req: NextRequest) {
  if (req.headers.get("x-admin-key") !== process.env.ADMIN_API_KEY) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!pg) return NextResponse.json({ error: "db not configured" }, { status: 500 });

  const text = await req.text();
  let rows: Row[];
  try {
    rows = parse(text, { columns: true, skip_empty_lines: true, relax_quotes: true }) as Row[];
  } catch (err) {
    return NextResponse.json({ error: `csv parse: ${String(err)}` }, { status: 400 });
  }

  const num = (v: string | undefined) => (v && v.trim() ? Number(v) : null);

  let inserted = 0;
  for (const r of rows) {
    const lng = num(r.lng);
    const lat = num(r.lat);
    if (lng == null || lat == null) continue;
    const acres = num(r.acres);
    const price = num(r.price);
    const ppa = price && acres ? price / acres : null;
    await pg`
      INSERT INTO real_estate_sites
        (name, address, city, state, county, acres, price, price_per_acre,
         zoning, broker_name, broker_phone, broker_email, listing_url,
         source, is_demo, geom)
      VALUES (
        ${r.name ?? "Unnamed"},
        ${r.address ?? null},
        ${r.city ?? null},
        ${r.state ?? ""},
        ${r.county ?? null},
        ${acres},
        ${price},
        ${ppa},
        ${r.zoning ?? null},
        ${r.broker_name ?? null},
        ${r.broker_phone ?? null},
        ${r.broker_email ?? null},
        ${r.listing_url ?? null},
        'CSV_IMPORT',
        false,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)
      )
    `;
    inserted++;
  }
  return NextResponse.json({ inserted });
}
