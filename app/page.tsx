"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { FilterPanel } from "@/components/FilterPanel";
import { SiteDetailPanel } from "@/components/SiteDetailPanel";
import { RankedTable } from "@/components/RankedTable";
import { AgentChat } from "@/components/AgentChat";
import { SetupBanner } from "@/components/SetupBanner";
import { ComparePanel } from "@/components/ComparePanel";
import type { Filters, Site } from "@/lib/types";
import { Flame } from "lucide-react";

const MapView = dynamic(() => import("@/components/Map").then((m) => m.MapView), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-background">
      <div className="text-xs text-muted-foreground">Loading map…</div>
    </div>
  )
});

export default function Home() {
  const [filters, setFilters] = useState<Filters>({});
  const [sites, setSites] = useState<Site[]>([]);
  const [subs, setSubs] = useState(null);
  const [lines, setLines] = useState(null);
  const [queue, setQueue] = useState(null);
  const [showQueue, setShowQueue] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  const compareSites = useMemo(
    () => sites.filter((s) => compareIds.includes(s.id)),
    [sites, compareIds]
  );

  const toggleCompare = useCallback((id: number) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 4 ? prev : [...prev, id]
    );
  }, []);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (filters.states?.length) p.set("states", filters.states.join(","));
    if (filters.minAcres) p.set("min_acres", String(filters.minAcres));
    if (filters.maxPrice) p.set("max_price", String(filters.maxPrice));
    if (filters.minScore) p.set("min_score", String(filters.minScore));
    return p.toString();
  }, [filters]);

  useEffect(() => {
    fetch(`/api/sites?${qs}`)
      .then((r) => r.json())
      .then((d) => setSites(d.sites ?? []))
      .catch(() => setSites([]));
  }, [qs]);

  useEffect(() => {
    const qp = filters.minVoltage ? `?voltage_min=${filters.minVoltage}` : "";
    fetch(`/api/layers/substations${qp}`).then((r) => r.json()).then(setSubs).catch(() => {});
    fetch(`/api/layers/transmission-lines${qp}`).then((r) => r.json()).then(setLines).catch(() => {});
    fetch(`/api/layers/queue?status=Active`).then((r) => r.json()).then(setQueue).catch(() => {});
  }, [filters.minVoltage]);

  const handleAgentSites = useCallback((ids: number[]) => {
    if (ids.length) setSelectedId(ids[0]);
  }, []);

  return (
    <div className="flex h-screen flex-col">
      <Header onOpenAgent={() => setAgentOpen(true)} />
      <SetupBanner />
      <div className="flex flex-1 overflow-hidden">
        <FilterPanel value={filters} onChange={setFilters} />
        <div className="relative flex-1">
          <MapView
            sites={sites}
            substations={subs}
            lines={lines}
            queue={queue}
            selectedId={selectedId}
            onSelect={setSelectedId}
            showQueue={showQueue}
          />
          <div className="absolute right-4 top-4 z-10 flex flex-col gap-2">
            <button
              onClick={() => setShowQueue((s) => !s)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold backdrop-blur ${
                showQueue ? "bg-orange-500/80 text-white" : "bg-card/80 text-foreground"
              }`}
            >
              <Flame size={12} className="mr-1 inline" />
              Queue heatmap
            </button>
            <div className="rounded-md bg-card/80 p-2 text-[10px] backdrop-blur">
              <div className="mb-1 font-bold">Voltage</div>
              <Legend label="500 kV" color="#7c3aed" />
              <Legend label="345 kV" color="#dc2626" />
              <Legend label="230 kV" color="#f59e0b" />
              <Legend label="138 kV" color="#10b981" />
              <Legend label="≤69 kV" color="#3b82f6" />
            </div>
          </div>
          <div className="absolute bottom-48 left-4 z-10 rounded-md bg-card/80 px-3 py-2 text-[10px] backdrop-blur">
            <span className="font-bold">{sites.length}</span> parcels · <span className="font-bold">{subs ? (subs as { features: unknown[] }).features.length : 0}</span> substations · <span className="font-bold">{lines ? (lines as { features: unknown[] }).features.length : 0}</span> line segments
          </div>
          {compareSites.length >= 2 && (
            <ComparePanel
              sites={compareSites}
              onClear={() => setCompareIds([])}
              onPickSite={setSelectedId}
            />
          )}
        </div>
        <SiteDetailPanel siteId={selectedId} />
      </div>
      <RankedTable
        sites={sites}
        selectedId={selectedId}
        onSelect={setSelectedId}
        compareIds={compareIds}
        onToggleCompare={toggleCompare}
      />
      <AgentChat
        open={agentOpen}
        onClose={() => setAgentOpen(false)}
        onSitesFromAgent={handleAgentSites}
      />
    </div>
  );
}

function Legend({ label, color }: { label: string; color: string }) {
  return (
    <div className="flex items-center gap-1">
      <span className="inline-block h-2 w-4 rounded" style={{ background: color }} />
      <span>{label}</span>
    </div>
  );
}
