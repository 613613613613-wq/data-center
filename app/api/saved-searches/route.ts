import { NextRequest, NextResponse } from "next/server";
import { sql as pg } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const SaveBody = z.object({
  name: z.string().min(1).max(200),
  filters: z.record(z.unknown()),
  alert_on_new: z.boolean().optional()
});

export async function GET() {
  if (!pg) return NextResponse.json({ saved: [] });
  const rows = await pg`
    SELECT id, name, filters, alert_on_new, created_at
    FROM saved_searches ORDER BY created_at DESC LIMIT 100
  `;
  return NextResponse.json({ saved: rows });
}

export async function POST(req: NextRequest) {
  if (!pg) return NextResponse.json({ error: "db not configured" }, { status: 500 });
  const body = SaveBody.parse(await req.json());
  const rows = await pg`
    INSERT INTO saved_searches (name, filters, alert_on_new)
    VALUES (${body.name}, ${JSON.stringify(body.filters)}::jsonb, ${body.alert_on_new ?? false})
    RETURNING id
  `;
  return NextResponse.json({ id: rows[0].id });
}
