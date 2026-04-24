"use client";

import type { ScoreBreakdown as SB } from "@/lib/types";
import { tierLabel } from "@/lib/scoring";
import { scoreColor } from "@/lib/utils";

export function ScoreBreakdown({ b }: { b: SB }) {
  const bar = (label: string, value: number, max: number, detail?: string) => (
    <div className="mb-2">
      <div className="flex justify-between text-[11px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-muted-foreground">
          {value.toFixed(0)}/{max}
        </span>
      </div>
      <div className="h-1.5 w-full rounded bg-secondary">
        <div
          className="h-full rounded bg-primary"
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
      {detail && <div className="text-[10px] text-muted-foreground">{detail}</div>}
    </div>
  );
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <div className="mb-3 flex items-baseline justify-between">
        <div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wide">Total</div>
          <div
            className="text-2xl font-bold"
            style={{ color: scoreColor(b.total) }}
          >
            {Math.round(b.total)}
            <span className="text-sm font-normal text-muted-foreground">/100</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wide">
            Tier {b.tier}
          </div>
          <div className="text-xs font-medium">{tierLabel(b.tier)}</div>
        </div>
      </div>
      {bar("Power (max 40)", b.power.points, 40, `sub ${b.power.substationProximity.distanceMiles?.toFixed(1) ?? "?"} mi · ${b.power.voltage.voltageKv ?? "?"} kV`)}
      {bar("Network (max 15)", b.network.points, 15, `peering ~${b.network.nearestPeeringMiles?.toFixed(0) ?? "?"} mi`)}
      {bar("Land (max 20)", b.land.points, 20, `${b.land.acres.value ?? "?"} ac · ${b.land.zoningFit.zoning ?? "unknown"}`)}
      {bar("Risk (max 15)", b.risk.points, 15, b.risk.deductions.map(d => d.reason).join("; ") || "no deductions")}
      {bar("Queue (max 10)", b.queue.points, 10, `${Math.round(b.queue.densityNearbyMw)} MW active within 5 mi`)}
      <div className="mt-2 text-[10px] text-muted-foreground border-t border-border pt-2">
        Confidence: <span className="font-bold text-foreground">{b.confidence.toUpperCase()}</span>.
        Estimated suitability based on public data. Actual available capacity requires utility confirmation and ISO interconnection study.
      </div>
    </div>
  );
}
