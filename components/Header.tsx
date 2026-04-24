"use client";

import { Zap, Sparkles, Save } from "lucide-react";

export function Header({ onOpenAgent }: { onOpenAgent: () => void }) {
  return (
    <header className="flex items-center justify-between border-b border-border bg-card px-6 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Zap size={16} />
        </div>
        <div>
          <div className="text-sm font-bold tracking-tight">PowerSite AI</div>
          <div className="text-xs text-muted-foreground">PJM Coverage · Agentic Site Selection</div>
        </div>
      </div>

      <nav className="flex items-center gap-2">
        <button
          className="rounded-md bg-secondary px-3 py-1.5 text-xs font-medium hover:bg-secondary/80"
        >
          <Save size={12} className="inline mr-1" /> Saved
        </button>
        <button
          onClick={onOpenAgent}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 animate-pulse-glow"
        >
          <Sparkles size={12} className="inline mr-1" /> Agent
        </button>
      </nav>
    </header>
  );
}
