import { NextResponse } from "next/server";
import { sql as pg, isDbConfigured } from "@/lib/db";
import { isAnthropicConfigured } from "@/lib/anthropic";
import { isGeminiConfigured } from "@/lib/gemini";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const checks = {
    db: { configured: isDbConfigured(), reachable: false, postgis: false, sites: 0, substations: 0 },
    anthropic: { configured: isAnthropicConfigured() },
    gemini: { configured: isGeminiConfigured() },
    earthEngineWorker: { configured: Boolean(process.env.EARTH_ENGINE_WORKER_URL), reachable: false },
    maptiler: { configured: Boolean(process.env.MAPTILER_API_KEY ?? process.env.NEXT_PUBLIC_MAPTILER_API_KEY) }
  };

  if (pg) {
    try {
      const r = await pg<{ postgis: string | null }[]>`
        SELECT extname AS postgis FROM pg_extension WHERE extname = 'postgis'
      `;
      checks.db.reachable = true;
      checks.db.postgis = r.length > 0;
      const s = await pg<{ c: string }[]>`SELECT COUNT(*)::text AS c FROM real_estate_sites`;
      checks.db.sites = Number(s[0]?.c ?? 0);
      const u = await pg<{ c: string }[]>`SELECT COUNT(*)::text AS c FROM substations`;
      checks.db.substations = Number(u[0]?.c ?? 0);
    } catch {
      // unreachable — leave reachable=false
    }
  }

  const eeUrl = process.env.EARTH_ENGINE_WORKER_URL;
  if (eeUrl) {
    try {
      const r = await fetch(`${eeUrl}/healthz`, { signal: AbortSignal.timeout(2000) });
      checks.earthEngineWorker.reachable = r.ok;
    } catch {
      // unreachable
    }
  }

  const ok =
    checks.db.configured && checks.db.reachable && checks.db.postgis;

  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 503 });
}
