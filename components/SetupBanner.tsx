"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

type Health = {
  ok: boolean;
  checks: {
    db: { configured: boolean; reachable: boolean; postgis: boolean; sites: number; substations: number };
    anthropic: { configured: boolean };
    gemini: { configured: boolean };
    earthEngineWorker: { configured: boolean; reachable: boolean };
    maptiler: { configured: boolean };
  };
};

export function SetupBanner() {
  const [h, setH] = useState<Health | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setH)
      .catch(() => {});
  }, []);

  if (!h || dismissed) return null;
  const issues = collectIssues(h);
  if (issues.length === 0) return null;

  return (
    <div className="border-b border-amber-500/40 bg-amber-500/10 px-6 py-2 text-xs">
      <div className="flex items-center gap-3">
        <AlertTriangle size={14} className="shrink-0 text-amber-400" />
        <div className="flex-1">
          <span className="font-bold text-amber-200">Setup incomplete: </span>
          <span className="text-amber-100/90">
            {issues.join(" · ")}
          </span>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-amber-200 hover:text-amber-100"
          aria-label="dismiss"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

function collectIssues(h: Health): string[] {
  const out: string[] = [];
  if (!h.checks.db.configured) out.push("DATABASE_URL not set");
  else if (!h.checks.db.reachable) out.push("DB unreachable");
  else if (!h.checks.db.postgis) out.push("PostGIS extension missing — run `npm run db:migrate`");
  else if (h.checks.db.sites === 0) out.push("No parcels — run `npm run db:seed:demo`");
  else if (h.checks.db.substations === 0) out.push("No substations — run `npm run db:seed:hifld` or db:seed:demo");
  if (!h.checks.anthropic.configured) out.push("ANTHROPIC_API_KEY missing (agent stubbed)");
  if (!h.checks.gemini.configured) out.push("GEMINI_API_KEY missing (imagery stubbed)");
  if (!h.checks.maptiler.configured) out.push("MAPTILER key missing (basemap fallback)");
  return out;
}
