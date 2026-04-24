import { NextRequest, NextResponse } from "next/server";
import { sql as pg } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const Query = z.object({
  status: z.string().optional(),
  iso: z.string().default("PJM"),
  limit: z.coerce.number().max(5000).default(2000)
});

export async function GET(req: NextRequest) {
  if (!pg) return NextResponse.json({ type: "FeatureCollection", features: [] });
  const q = Query.parse(Object.fromEntries(req.nextUrl.searchParams));

  const rows = await pg`
    SELECT id, queue_number, project_name, mw, status, fuel_type, state,
           ST_X(geom)::float AS lng,
           ST_Y(geom)::float AS lat
    FROM interconnection_queue
    WHERE iso = ${q.iso}
      AND geom IS NOT NULL
      ${q.status ? pg`AND status = ${q.status}` : pg``}
    LIMIT ${q.limit}
  `;

  return NextResponse.json({
    type: "FeatureCollection",
    features: rows
      .filter((r: Record<string, unknown>) => r.lng != null && r.lat != null)
      .map((r: Record<string, unknown>) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r.lng, r.lat] },
        properties: {
          id: r.id,
          queue_number: r.queue_number,
          project_name: r.project_name,
          mw: r.mw,
          status: r.status,
          fuel_type: r.fuel_type,
          state: r.state
        }
      }))
  });
}
