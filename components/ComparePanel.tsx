"use client";

import { useEffect, useState } from "react";
import type { Site } from "@/lib/types";
import { fmtAcres, fmtUsd, scoreColor } from "@/lib/utils";
import { tierLabel } from "@/lib/scoring";
import { X, GitCompareArrows } from "lucide-react";

export function ComparePanel({
  sites,
  onClear,
  onPickSite
}: {
  sites: Site[];
  onClear: () => void;
  onPickSite: (id: number) => void;
}) {
  const [details, setDetails] = useState<
    Record<number, { context: { nearestSubstationName: string | null; substationMiles: number | null; substationVoltage: number | null; queueDensityMw: number; nearestPeeringMiles: number | null } }>
  >({});

  useEffect(() => {
    let alive = true;
    Promise.all(
      sites.map((s) =>
        fetch(`/api/sites/${s.id}`)
          .then((r) => r.json())
          .then((d) => [s.id, d] as const)
      )
    ).then((rows) => {
      if (!alive) return;
      const next: typeof details = {};
      for (const [id, d] of rows) next[id] = d as (typeof details)[number];
      setDetails(next);
    });
    return () => {
      alive = false;
    };
  }, [sites]);

  if (sites.length < 2) return null;

  const Row = ({ label, values }: { label: string; values: string[] }) => (
    <tr className="border-b border-border">
      <td className="py-1.5 pr-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </td>
      {values.map((v, i) => (
        <td key={i} className="py-1.5 pr-3 font-mono text-[11px]">
          {v}
        </td>
      ))}
    </tr>
  );

  return (
    <div className="absolute left-1/2 top-20 z-30 w-[700px] -translate-x-1/2 rounded-md border border-border bg-card shadow-2xl">
      <div className="flex items-center justify-between border-b border-border p-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <GitCompareArrows size={14} /> Compare {sites.length} sites
        </div>
        <button onClick={onClear} className="text-muted-foreground hover:text-foreground">
          <X size={14} />
        </button>
      </div>
      <div className="overflow-x-auto p-3">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              <th className="py-2 pr-3 text-left text-[10px] uppercase tracking-wider text-muted-foreground" />
              {sites.map((s) => (
                <th key={s.id} className="py-2 pr-3 text-left">
                  <button
                    onClick={() => onPickSite(s.id)}
                    className="text-xs font-bold hover:text-primary"
                  >
                    {s.name}
                  </button>
                  <div className="text-[10px] text-muted-foreground">
                    {s.county ?? "—"}, {s.state}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="Score" values={sites.map((s) => `${Math.round(s.score?.total ?? 0)}/100`)} />
            <Row
              label="Tier"
              values={sites.map((s) => (s.score?.tier != null ? `${s.score.tier} — ${tierLabel(s.score.tier)}` : "—"))}
            />
            <Row label="Acres" values={sites.map((s) => fmtAcres(s.acres))} />
            <Row label="Price" values={sites.map((s) => fmtUsd(s.price))} />
            <Row label="$/acre" values={sites.map((s) => fmtUsd(s.pricePerAcre))} />
            <Row label="Zoning" values={sites.map((s) => s.zoning ?? "—")} />
            <Row
              label="Substation"
              values={sites.map((s) => details[s.id]?.context.nearestSubstationName ?? "…")}
            />
            <Row
              label="Sub miles"
              values={sites.map((s) =>
                details[s.id]?.context.substationMiles?.toFixed(1) ?? "…"
              )}
            />
            <Row
              label="Voltage kV"
              values={sites.map((s) => String(details[s.id]?.context.substationVoltage ?? "…"))}
            />
            <Row
              label="Queue MW (5mi)"
              values={sites.map((s) =>
                details[s.id]?.context.queueDensityMw != null
                  ? String(Math.round(details[s.id]!.context.queueDensityMw))
                  : "…"
              )}
            />
            <Row
              label="Peering mi"
              values={sites.map((s) =>
                details[s.id]?.context.nearestPeeringMiles != null
                  ? `~${details[s.id]!.context.nearestPeeringMiles}`
                  : "…"
              )}
            />
            <tr>
              <td className="py-2 pr-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Score bar
              </td>
              {sites.map((s) => {
                const v = s.score?.total ?? 0;
                return (
                  <td key={s.id} className="py-2 pr-3">
                    <div className="h-1.5 w-full rounded bg-secondary">
                      <div
                        className="h-full rounded"
                        style={{
                          width: `${Math.min(100, v)}%`,
                          background: scoreColor(v)
                        }}
                      />
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
