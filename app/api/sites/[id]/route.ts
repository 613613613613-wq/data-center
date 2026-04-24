import { NextRequest, NextResponse } from "next/server";
import { getSite, siteContext } from "@/lib/sites";
import { sql as pg } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const site = await getSite(id);
  if (!site) return NextResponse.json({ error: "not found" }, { status: 404 });
  const ctx = await siteContext(site.lat, site.lng);

  let satellite: unknown = null;
  let brief: string | null = null;
  if (pg) {
    const s = await pg`
      SELECT slope_pct, elevation_m, land_cover, vegetation_index,
             imperviousness_pct, flood_proximity_m, imagery_date,
             imagery_thumbnail_url
      FROM satellite_analyses WHERE site_id = ${id}
      ORDER BY created_at DESC LIMIT 1
    `;
    satellite = s[0] ?? null;
    const b = await pg`
      SELECT report_md FROM ai_site_reports
      WHERE site_id = ${id} ORDER BY created_at DESC LIMIT 1
    `;
    brief = b[0]?.report_md ?? null;
  }

  return NextResponse.json({ site, context: ctx, satellite, brief });
}
