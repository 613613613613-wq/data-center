import { NextRequest, NextResponse } from "next/server";
import { listSites } from "@/lib/sites";
import { z } from "zod";

export const dynamic = "force-dynamic";

const Query = z.object({
  states: z.string().optional(),
  min_acres: z.coerce.number().optional(),
  max_price: z.coerce.number().optional(),
  min_score: z.coerce.number().optional(),
  bbox: z.string().optional()
});

export async function GET(req: NextRequest) {
  const q = Query.parse(Object.fromEntries(req.nextUrl.searchParams));
  const bbox = q.bbox?.split(",").map(Number);
  const sites = await listSites({
    states: q.states ? q.states.split(",") : undefined,
    minAcres: q.min_acres,
    maxPrice: q.max_price,
    minScore: q.min_score,
    bbox: bbox && bbox.length === 4 ? (bbox as [number, number, number, number]) : undefined
  });
  return NextResponse.json({ count: sites.length, sites });
}
