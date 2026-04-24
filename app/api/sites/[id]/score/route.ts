import { NextRequest, NextResponse } from "next/server";
import { computeAndStoreScore } from "@/lib/sites";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const b = await computeAndStoreScore(id);
  if (!b) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ site_id: id, breakdown: b });
}
