"use client";

import { useState } from "react";
import { PJM_STATES } from "@/lib/geo";
import type { Filters } from "@/lib/types";

export function FilterPanel({ value, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  const [local, setLocal] = useState<Filters>(value);

  const apply = () => onChange(local);
  const reset = () => {
    setLocal({});
    onChange({});
  };
  const toggleState = (s: string) => {
    const cur = local.states ?? [];
    const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s];
    setLocal({ ...local, states: next.length ? next : undefined });
  };

  return (
    <aside className="flex h-full w-[260px] flex-col border-r border-border bg-card p-4 overflow-y-auto">
      <h2 className="mb-3 text-xs font-bold tracking-wider text-muted-foreground uppercase">Filters</h2>

      <Section label="States">
        <div className="flex flex-wrap gap-1">
          {PJM_STATES.map((s) => (
            <button
              key={s}
              onClick={() => toggleState(s)}
              className={`rounded px-2 py-0.5 text-[10px] font-bold transition ${
                local.states?.includes(s)
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </Section>

      <Section label="Min Acres">
        <Slider
          min={0}
          max={500}
          step={25}
          value={local.minAcres ?? 0}
          onChange={(v) => setLocal({ ...local, minAcres: v || undefined })}
          display={local.minAcres ? `${local.minAcres}+` : "any"}
        />
      </Section>

      <Section label="Max Price ($M)">
        <Slider
          min={0}
          max={100}
          step={5}
          value={(local.maxPrice ?? 0) / 1_000_000}
          onChange={(v) => setLocal({ ...local, maxPrice: v ? v * 1_000_000 : undefined })}
          display={local.maxPrice ? `$${(local.maxPrice / 1_000_000).toFixed(0)}M` : "any"}
        />
      </Section>

      <Section label="Max dist to substation (mi)">
        <Slider
          min={0}
          max={25}
          step={1}
          value={local.maxDistanceToSubstation ?? 0}
          onChange={(v) => setLocal({ ...local, maxDistanceToSubstation: v || undefined })}
          display={local.maxDistanceToSubstation ? `${local.maxDistanceToSubstation} mi` : "any"}
        />
      </Section>

      <Section label="Min Voltage (kV)">
        <div className="flex gap-1">
          {[0, 69, 138, 230, 345, 500].map((v) => (
            <button
              key={v}
              onClick={() => setLocal({ ...local, minVoltage: v || undefined })}
              className={`rounded px-2 py-1 text-[10px] font-bold ${
                (local.minVoltage ?? 0) === v
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              {v || "any"}
            </button>
          ))}
        </div>
      </Section>

      <Section label="Min Score">
        <Slider
          min={0}
          max={100}
          step={5}
          value={local.minScore ?? 0}
          onChange={(v) => setLocal({ ...local, minScore: v || undefined })}
          display={local.minScore ? `≥ ${local.minScore}` : "any"}
        />
      </Section>

      <div className="mt-auto flex gap-2 pt-4">
        <button
          onClick={apply}
          className="flex-1 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
        >
          Apply
        </button>
        <button
          onClick={reset}
          className="rounded-md bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground"
        >
          Reset
        </button>
      </div>
    </aside>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">{label}</div>
      {children}
    </div>
  );
}

function Slider({
  min, max, step, value, onChange, display
}: { min: number; max: number; step: number; value: number; onChange: (v: number) => void; display: string }) {
  return (
    <div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary"
      />
      <div className="text-[10px] text-muted-foreground">{display}</div>
    </div>
  );
}
