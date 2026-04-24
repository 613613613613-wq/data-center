"use client";

import { useState } from "react";
import type { Site } from "@/lib/types";
import { fmtAcres, fmtUsd, scoreColor } from "@/lib/utils";

type SortKey = "score" | "acres" | "price" | "state";

export function RankedTable({
  sites,
  selectedId,
  onSelect,
  compareIds,
  onToggleCompare
}: {
  sites: Site[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  compareIds: number[];
  onToggleCompare: (id: number) => void;
}) {
  const [sort, setSort] = useState<SortKey>("score");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const sorted = [...sites].sort((a, b) => {
    const get = (s: Site): number | string => {
      switch (sort) {
        case "score": return s.score?.total ?? -1;
        case "acres": return s.acres ?? 0;
        case "price": return s.price ?? Number.MAX_SAFE_INTEGER;
        case "state": return s.state;
      }
    };
    const av = get(a);
    const bv = get(b);
    if (typeof av === "string" && typeof bv === "string") {
      return dir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    }
    return dir === "asc" ? Number(av) - Number(bv) : Number(bv) - Number(av);
  });

  const th = (label: string, key: SortKey) => (
    <th
      onClick={() => {
        if (sort === key) setDir(dir === "asc" ? "desc" : "asc");
        else { setSort(key); setDir("desc"); }
      }}
      className="cursor-pointer px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
    >
      {label} {sort === key && (dir === "asc" ? "↑" : "↓")}
    </th>
  );

  return (
    <div className="h-48 overflow-y-auto border-t border-border bg-card">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-border">
            <th className="w-8 px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              ⇄
            </th>
            {th("Score", "score")}
            <th className="px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Name
            </th>
            {th("State", "state")}
            {th("Acres", "acres")}
            {th("Price", "price")}
            <th className="px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Zoning
            </th>
            <th className="px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Broker
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((s, i) => (
            <tr
              key={s.id}
              onClick={() => onSelect(s.id)}
              className={`cursor-pointer border-b border-border hover:bg-secondary/30 ${
                s.id === selectedId ? "bg-secondary/60" : ""
              }`}
            >
              <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={compareIds.includes(s.id)}
                  onChange={() => onToggleCompare(s.id)}
                  className="h-3 w-3 accent-primary"
                  aria-label={`Compare ${s.name}`}
                />
              </td>
              <td className="px-3 py-2">
                <span
                  className="score-badge"
                  style={{ backgroundColor: scoreColor(s.score?.total ?? 0), color: "#000" }}
                >
                  {s.score?.total != null ? Math.round(s.score.total) : "—"}
                </span>
                {i < 3 && s.score?.total != null && (
                  <span className="ml-1 inline-block rounded bg-amber-500/30 px-1 text-[10px] text-amber-300">
                    TOP
                  </span>
                )}
              </td>
              <td className="px-3 py-2 font-medium">{s.name}</td>
              <td className="px-3 py-2">{s.state}</td>
              <td className="px-3 py-2">{fmtAcres(s.acres)}</td>
              <td className="px-3 py-2">{fmtUsd(s.price)}</td>
              <td className="px-3 py-2 text-muted-foreground">{s.zoning ?? "—"}</td>
              <td className="px-3 py-2 text-muted-foreground">{s.brokerName ?? "—"}</td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                No sites match. Adjust filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
