"use client";

import { useRef, useState } from "react";
import { Send, X, Sparkles } from "lucide-react";

type Event =
  | { type: "plan"; text: string }
  | { type: "tool_call"; step: number; tool: string; input: Record<string, unknown> }
  | { type: "tool_result"; step: number; output: unknown; durationMs: number }
  | { type: "final"; text: string; trace: unknown[] }
  | { type: "error"; message: string };

type Turn = { role: "user" | "assistant"; text: string; trace?: Event[] };

export function AgentChat({ open, onClose, onSitesFromAgent }: {
  open: boolean;
  onClose: () => void;
  onSitesFromAgent: (ids: number[]) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [currentTrace, setCurrentTrace] = useState<Event[]>([]);
  const [currentPlan, setCurrentPlan] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  if (!open) return null;

  const submit = async () => {
    const q = input.trim();
    if (!q || busy) return;
    setInput("");
    setTurns((t) => [...t, { role: "user", text: q }]);
    setBusy(true);
    setCurrentTrace([]);
    setCurrentPlan("");

    const res = await fetch("/api/agent/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: q })
    });
    const reader = res.body?.getReader();
    if (!reader) { setBusy(false); return; }
    const dec = new TextDecoder();
    let buf = "";
    const trace: Event[] = [];
    let finalText = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split("\n\n");
      buf = parts.pop() ?? "";
      for (const p of parts) {
        const evtLine = p.split("\n").find((l) => l.startsWith("event:"));
        const dataLine = p.split("\n").find((l) => l.startsWith("data:"));
        if (!evtLine || !dataLine) continue;
        const type = evtLine.slice(6).trim();
        const payload = JSON.parse(dataLine.slice(5).trim());
        const ev = { type, ...payload } as Event;
        trace.push(ev);
        setCurrentTrace([...trace]);
        if (ev.type === "plan") setCurrentPlan(ev.text);
        if (ev.type === "final") finalText = ev.text;
      }
    }

    setTurns((t) => [...t, { role: "assistant", text: finalText, trace }]);
    const ids = extractSiteIds(finalText, trace);
    if (ids.length) onSitesFromAgent(ids);
    setCurrentTrace([]);
    setCurrentPlan("");
    setBusy(false);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-[480px] flex-col border-l border-border bg-card shadow-2xl">
      <div className="flex items-center justify-between border-b border-border p-3">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-primary" />
          <span className="text-sm font-bold">PowerSite Agent</span>
          <span className="text-[10px] text-muted-foreground">Claude Opus 4.7 · 8 tools</span>
        </div>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {turns.length === 0 && (
          <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            <div className="mb-2 font-bold text-foreground">Try asking:</div>
            <ul className="space-y-1 text-left">
              <li className="cursor-pointer hover:text-foreground" onClick={() => setInput("Find me 150+ acre parcels in PJM within 3 miles of 230kV+ infrastructure with low queue congestion")}>
                — Find 150+ acre parcels near 230kV+ with low queue congestion
              </li>
              <li className="cursor-pointer hover:text-foreground" onClick={() => setInput("Compare the top 3 candidates in Virginia")}>
                — Compare the top 3 VA candidates
              </li>
              <li className="cursor-pointer hover:text-foreground" onClick={() => setInput("What's the slope and flood risk on the highest-scoring site?")}>
                — Slope & flood risk on top site
              </li>
            </ul>
          </div>
        )}

        {turns.map((t, i) => (
          <div key={i}>
            {t.role === "user" ? (
              <div className="rounded-md bg-primary/10 p-2 text-xs">
                <b>You:</b> {t.text}
              </div>
            ) : (
              <div>
                {t.trace && t.trace.length > 0 && (
                  <details className="mb-2 text-[10px]">
                    <summary className="cursor-pointer text-muted-foreground">
                      reasoning trace ({t.trace.length} events)
                    </summary>
                    <div className="mt-1">
                      {t.trace.map((e, j) => <TraceRow ev={e} key={j} />)}
                    </div>
                  </details>
                )}
                <div className="rounded-md bg-secondary/40 p-2 text-xs whitespace-pre-wrap">
                  {t.text}
                </div>
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="rounded-md border border-dashed border-primary/40 p-3 text-xs">
            <div className="mb-1 font-bold text-primary">Agent thinking…</div>
            {currentPlan && <div className="mb-2 italic text-muted-foreground">{currentPlan}</div>}
            {currentTrace.slice(-5).map((e, i) => <TraceRow ev={e} key={i} />)}
          </div>
        )}

        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-2">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
            placeholder="Ask the agent…"
            className="flex-1 rounded-md bg-background px-3 py-2 text-xs outline-none ring-primary focus:ring-2"
          />
          <button
            onClick={submit}
            disabled={busy || !input.trim()}
            className="rounded-md bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function TraceRow({ ev }: { ev: Event }) {
  if (ev.type === "plan") return <div className="trace-step">[plan] {ev.text}</div>;
  if (ev.type === "tool_call")
    return <div className="trace-step">[tool:{ev.tool}] {JSON.stringify(ev.input).slice(0, 120)}</div>;
  if (ev.type === "tool_result")
    return (
      <div className="trace-step text-muted-foreground">
        ↳ {ev.durationMs}ms · {JSON.stringify(ev.output).slice(0, 120)}…
      </div>
    );
  if (ev.type === "error") return <div className="trace-step text-red-400">[error] {ev.message}</div>;
  return null;
}

function extractSiteIds(text: string, trace: Event[]): number[] {
  const ids = new Set<number>();
  for (const ev of trace) {
    if (ev.type === "tool_result" && ev.output && typeof ev.output === "object") {
      const arr = Array.isArray(ev.output) ? ev.output : [ev.output];
      for (const v of arr) {
        if (v && typeof v === "object" && "id" in v && typeof (v as { id: unknown }).id === "number") {
          ids.add((v as { id: number }).id);
        }
      }
    }
  }
  const re = /site[_ ]id[^\d]*(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) ids.add(Number(m[1]));
  return Array.from(ids);
}
