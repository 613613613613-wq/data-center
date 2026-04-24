import { NextRequest } from "next/server";
import { renderToStream } from "@react-pdf/renderer";
import { SiteReport } from "@/lib/pdf/site-report";
import { getSite, siteContext } from "@/lib/sites";
import { satelliteAnalyze } from "@/lib/earth-engine";
import { sql as pg } from "@/lib/db";
import { createElement } from "react";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const site = await getSite(id);
  if (!site) return new Response("not found", { status: 404 });
  const ctx = await siteContext(site.lat, site.lng);

  const sat = await satelliteAnalyze(id, site.lat, site.lng);
  let briefMd = "";
  if (pg) {
    const r = await pg`
      SELECT report_md FROM ai_site_reports
      WHERE site_id = ${id} ORDER BY created_at DESC LIMIT 1
    `;
    briefMd = r[0]?.report_md ?? "";
  }

  const element = createElement(SiteReport, {
    site,
    score: site.score ?? null,
    context: ctx,
    satellite: sat,
    briefMd
  });

  const stream = await renderToStream(element as React.ReactElement);
  const chunks: Buffer[] = [];
  for await (const chunk of stream as unknown as AsyncIterable<Buffer>) chunks.push(chunk);
  const buf = Buffer.concat(chunks);

  return new Response(buf, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="site-${id}.pdf"`
    }
  });
}
