import { NextRequest, NextResponse } from "next/server";
import { sql as pg } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const Query = z.object({
  bbox: z.string().optional(),
  voltage_min: z.coerce.number().optional(),
  state: z.string().optional(),
  limit: z.coerce.number().max(10_000).default(5000)
});

export async function GET(req: NextRequest) {
  if (!pg) return NextResponse.json({ type: "FeatureCollection", features: [] });
  const q = Query.parse(Object.fromEntries(req.nextUrl.searchParams));
  const bbox = q.bbox?.split(",").map(Number);

  const rows = await pg`
    SELECT id, name, owner, voltage_kv, state,
           ST_X(geom)::float AS lng,
           ST_Y(geom)::float AS lat
    FROM substations
    WHERE TRUE
      ${q.voltage_min ? pg`AND voltage_kv >= ${q.voltage_min}` : pg``}
      ${q.state ? pg`AND state = ${q.state}` : pg``}
      ${bbox && bbox.length === 4
        ? pg`AND ST_Intersects(geom, ST_MakeEnvelope(${bbox[0]}, ${bbox[1]}, ${bbox[2]}, ${bbox[3]}, 4326))`
        : pg``}
    ORDER BY voltage_kv DESC NULLS LAST
    LIMIT ${q.limit}
  `;

  return NextResponse.json({
    type: "FeatureCollection",
    features: rows.map((r: Record<string, unknown>) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.lng, r.lat] },
      properties: {
        id: r.id,
        name: r.name,
        owner: r.owner,
        voltage_kv: r.voltage_kv,
        state: r.state
      }
    }))
  });
}
