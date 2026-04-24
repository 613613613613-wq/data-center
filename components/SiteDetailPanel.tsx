"use client";

import { useEffect, useState } from "react";
import type { Site, ScoreBreakdown as SBT } from "@/lib/types";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { fmtAcres, fmtUsd } from "@/lib/utils";
import { FileDown, Satellite, Sparkles } from "lucide-react";

type FullSite = {
  site: Site;
  context: {
    substationMiles: number | null;
    substationVoltage: number | null;
    nearestSubstationName: string | null;
    transmissionMiles: number | null;
    highestVoltageKv: number | null;
    nearestPeeringMiles: number | null;
    queueDensityMw: number;
  };
  satellite: {
    slope_pct: number | null;
    elevation_m: number | null;
    land_cover: string | null;
    imagery_thumbnail_url: string | null;
  } | null;
  brief: string | null;
};

export function SiteDetailPanel({ siteId }: { siteId: number | null }) {
  const [data, setData] = useState<FullSite | null>(null);
  const [loading, setLoading] = useState(false);
  const [brief, setBrief] = useState<string>("");
  const [briefing, setBriefing] = useState(false);
  const [satBusy, setSatBusy] = useState(false);

  useEffect(() => {
    if (siteId == null) { setData(null); setBrief(""); return; }
    setLoading(true);
    fetch(`/api/sites/${siteId}`)
      .then((r) => r.json())
      .then((d) => {
        setData(d as FullSite);
        setBrief((d as FullSite).brief ?? "");
      })
      .finally(() => setLoading(false));
  }, [siteId]);

  if (siteId == null) {
    return (
      <aside className="flex h-full w-[380px] items-center justify-center border-l border-border bg-card p-6 text-center text-xs text-muted-foreground">
        Select a parcel to see score, satellite analysis, and AI brief.
      </aside>
    );
  }
  if (loading || !data) {
    return (
      <aside className="flex h-full w-[380px] items-center justify-center border-l border-border bg-card">
        <div className="text-xs text-muted-foreground">Loading…</div>
      </aside>
    );
  }

  const site = data.site;
  const score = site.score as SBT | undefined;

  const runBrief = async () => {
    setBriefing(true);
    setBrief("");
    try {
      const res = await fetch(`/api/sites/${siteId}/analyze`, { method: "POST" });
      const reader = res.body?.getReader();
      if (!reader) return;
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const p of parts) {
          const lines = p.split("\n");
          const evt = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
          const payload = lines.find((l) => l.startsWith("data:"))?.slice(5).trim();
          if (!evt || !payload) continue;
          if (evt === "text") {
            try {
              const s = JSON.parse(payload);
              setBrief((b) => b + (typeof s === "string" ? s : ""));
            } catch {}
          }
        }
      }
    } finally {
      setBriefing(false);
    }
  };

  const runSatellite = async () => {
    setSatBusy(true);
    try {
      await fetch(`/api/sites/${siteId}/satellite-analyze`, { method: "POST" });
      const d = await fetch(`/api/sites/${siteId}`).then((r) => r.json());
      setData(d as FullSite);
    } finally {
      setSatBusy(false);
    }
  };

  return (
    <aside className="flex h-full w-[380px] flex-col overflow-y-auto border-l border-border bg-card">
      <div className="border-b border-border p-4">
        <h3 className="text-sm font-bold">{site.name}</h3>
        <p className="text-xs text-muted-foreground">
          {site.county ?? "—"}, {site.state} · {fmtAcres(site.acres)} · {fmtUsd(site.price)}
        </p>
        {site.isDemo && (
          <div className="mt-1 inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
            DEMO
          </div>
        )}
      </div>

      {data.satellite?.imagery_thumbnail_url && (
        <img
          src={data.satellite.imagery_thumbnail_url}
          alt="satellite"
          className="h-40 w-full object-cover"
        />
      )}

      <div className="p-4 space-y-3">
        {score && <ScoreBreakdown b={score} />}

        <div className="rounded-md border border-border bg-background p-3">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
            Context
          </div>
          <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
            <dt className="text-muted-foreground">Nearest substation</dt>
            <dd className="font-mono text-right">{data.context.nearestSubstationName ?? "—"}</dd>
            <dt className="text-muted-foreground">Substation distance</dt>
            <dd className="font-mono text-right">{data.context.substationMiles?.toFixed(1) ?? "—"} mi</dd>
            <dt className="text-muted-foreground">Voltage</dt>
            <dd className="font-mono text-right">{data.context.substationVoltage ?? "—"} kV</dd>
            <dt className="text-muted-foreground">Line distance</dt>
            <dd className="font-mono text-right">{data.context.transmissionMiles?.toFixed(1) ?? "—"} mi</dd>
            <dt className="text-muted-foreground">Highest nearby kV</dt>
            <dd className="font-mono text-right">{data.context.highestVoltageKv ?? "—"}</dd>
            <dt className="text-muted-foreground">Queue density (5mi)</dt>
            <dd className="font-mono text-right">{Math.round(data.context.queueDensityMw)} MW</dd>
            <dt className="text-muted-foreground">Peering</dt>
            <dd className="font-mono text-right">~{data.context.nearestPeeringMiles ?? "—"} mi</dd>
          </dl>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={runBrief}
            disabled={briefing}
            className="flex items-center justify-center gap-1 rounded-md bg-primary px-2 py-2 text-[11px] font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Sparkles size={12} /> {briefing ? "Brief…" : "AI Brief"}
          </button>
          <button
            onClick={runSatellite}
            disabled={satBusy}
            className="flex items-center justify-center gap-1 rounded-md bg-secondary px-2 py-2 text-[11px] font-bold disabled:opacity-60"
          >
            <Satellite size={12} /> {satBusy ? "…" : "Satellite"}
          </button>
          <a
            href={`/api/sites/${siteId}/export-pdf`}
            target="_blank"
            rel="noreferrer"
            className="col-span-2 flex items-center justify-center gap-1 rounded-md border border-border px-2 py-2 text-[11px] font-bold"
          >
            <FileDown size={12} /> Export PDF
          </a>
        </div>

        {brief && (
          <div className="rounded-md border border-border bg-background p-3">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              AI Brief
            </div>
            <pre className="whitespace-pre-wrap text-[11px] leading-relaxed font-sans">{brief}</pre>
          </div>
        )}
      </div>
    </aside>
  );
}
