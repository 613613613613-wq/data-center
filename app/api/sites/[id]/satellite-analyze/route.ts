import { NextRequest, NextResponse } from "next/server";
import { getSite } from "@/lib/sites";
import { satelliteAnalyze } from "@/lib/earth-engine";
import { sql as pg } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const site = await getSite(id);
  if (!site) return NextResponse.json({ error: "not found" }, { status: 404 });
  const a = await satelliteAnalyze(id, site.lat, site.lng);
  if (pg) {
    await pg`
      INSERT INTO satellite_analyses
        (site_id, slope_pct, elevation_m, land_cover, vegetation_index,
         imperviousness_pct, flood_proximity_m, imagery_date,
         imagery_thumbnail_url, raw)
      VALUES (
        ${id}, ${a.slopePctMean}, ${a.elevationMMean}, ${a.landCoverClass},
        ${a.ndviMean}, ${a.imperviousnessPct}, ${a.floodProximityM},
        ${a.imageryDate}, ${a.imageryThumbnailUrl},
        ${JSON.stringify(a)}::jsonb
      )
    `;
  }
  return NextResponse.json(a);
}
