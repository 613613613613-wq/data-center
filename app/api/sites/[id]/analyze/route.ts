/**
 * Generate an AI site brief. Streams markdown via SSE.
 */
import { NextRequest } from "next/server";
import { getSite, siteContext, computeAndStoreScore } from "@/lib/sites";
import { anthropic, ORCHESTRATOR_MODEL, isAnthropicConfigured } from "@/lib/anthropic";
import { satelliteAnalyze } from "@/lib/earth-engine";
import { analyzeImagery } from "@/lib/gemini-imagery";
import { tierLabel, tierDisclaimer } from "@/lib/scoring";
import { sql as pg } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const site = await getSite(id);
  if (!site) return new Response("not found", { status: 404 });

  const ctx = await siteContext(site.lat, site.lng);
  const score = site.score ?? (await computeAndStoreScore(id)) ?? null;
  const sat = await satelliteAnalyze(id, site.lat, site.lng);
  const imagery = await analyzeImagery(sat.imageryThumbnailUrl, {
    acres: site.acres,
    nearestSubstationName: ctx.nearestSubstationName ?? undefined,
    voltageKv: ctx.substationVoltage
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (type: string, data: unknown) =>
        controller.enqueue(encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`));

      emit("meta", { site, context: ctx, score, satellite: sat, imagery });

      const disclaimer = `\n\n---\n*${tierDisclaimer}*`;

      if (!isAnthropicConfigured()) {
        const stub = stubBrief(site, ctx, score?.total ?? null, imagery) + disclaimer;
        emit("text", stub);
        if (pg) {
          await pg`
            INSERT INTO ai_site_reports (site_id, model, report_md)
            VALUES (${id}, 'stub', ${stub})
          `;
        }
        emit("done", {});
        controller.close();
        return;
      }

      const client = anthropic();
      const prompt = `Produce an investor-grade site brief for this data center candidate.
Use crisp prose, professional tone, no marketing fluff. Preserve all disclaimers.

SITE: ${JSON.stringify(site, null, 2)}
CONTEXT: ${JSON.stringify(ctx, null, 2)}
SCORE: ${JSON.stringify(score, null, 2)}
SATELLITE: ${JSON.stringify(sat, null, 2)}
IMAGERY FINDINGS: ${JSON.stringify(imagery, null, 2)}

Structure the brief as markdown with sections:
- Headline (1 line, includes estimated MW tier)
- Executive Summary (2-3 sentences)
- Power Infrastructure (substation, line, voltage, queue)
- Site Characteristics (acres, zoning, topography via satellite)
- Network Proximity (peering)
- Risks & Unknowns
- Recommended Next Steps (diligence items)

Always caveat capacity with: "Estimated; requires utility confirmation and ISO interconnection study."`;

      try {
        const resp = await client.messages.stream({
          model: ORCHESTRATOR_MODEL,
          max_tokens: 2048,
          system:
            "You are a data center site-selection analyst writing an investor brief. Be specific, concise, and never fabricate numbers.",
          messages: [{ role: "user", content: prompt }]
        });

        let full = "";
        for await (const ev of resp) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            full += ev.delta.text;
            emit("text", ev.delta.text);
          }
        }
        full += disclaimer;
        emit("text", disclaimer);
        if (pg) {
          await pg`
            INSERT INTO ai_site_reports (site_id, model, report_md)
            VALUES (${id}, ${ORCHESTRATOR_MODEL}, ${full})
          `;
        }
        emit("done", {});
      } catch (err) {
        emit("error", { message: String(err) });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no"
    }
  });
}

function stubBrief(
  site: ReturnType<typeof Object.assign>,
  ctx: Awaited<ReturnType<typeof siteContext>>,
  total: number | null,
  imagery: { summary: string }
): string {
  const tierTxt = total != null ? `Estimated tier: ${total.toFixed(0)}/100 — ${tierLabel(Math.min(5, Math.max(0, Math.floor(total / 18))))}` : "Estimated tier: pending";
  return `# ${site.name}

**${tierTxt}** (ANTHROPIC_API_KEY not set — stub narrative)

## Executive Summary
A ${site.acres ?? "?"}-acre parcel in ${site.county ?? site.state}, ${site.state} with ${ctx.nearestSubstationName ?? "nearest substation unavailable"} at ${ctx.substationMiles?.toFixed(1) ?? "?"} mi (${ctx.substationVoltage ?? "?"} kV). ${imagery.summary}

## Power Infrastructure
- Nearest substation: ${ctx.nearestSubstationName ?? "n/a"} at ${ctx.substationMiles?.toFixed(1) ?? "?"} mi
- Nearest transmission line: ${ctx.transmissionMiles?.toFixed(1) ?? "?"} mi
- Highest nearby voltage (5 mi): ${ctx.highestVoltageKv ?? "?"} kV
- Active queue MW within 5 mi: ${Math.round(ctx.queueDensityMw)}

## Site Characteristics
- Acres: ${site.acres}; Zoning: ${site.zoning ?? "unknown"}
- Price: ${site.price ? `$${(site.price / 1e6).toFixed(1)}M` : "unlisted"}

## Network Proximity
Nearest peering metro: ~${ctx.nearestPeeringMiles ?? "?"} mi.

## Risks & Unknowns
Flood status and fiber proximity are not yet confirmed. Broker contact: ${site.brokerName ?? "none on file"}.

## Recommended Next Steps
1. Request utility capacity confirmation.
2. Pull fiber availability from carrier.
3. Order Phase I environmental.
4. Verify zoning with county.`;
}
