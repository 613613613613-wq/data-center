# PowerSite AI

**AI-driven data center site selection for PJM territory.**
Substations + transmission lines + interconnection queue + parcels + satellite
intelligence on a single map, fronted by an agentic orchestrator that
decomposes natural-language queries into geospatial sub-queries.

Built on Next.js 14, MapLibre + deck.gl, Neon Postgres + PostGIS, Claude
Opus 4.7 (agent orchestrator + briefs), Gemini 2.5 Pro (multimodal satellite
imagery), and a Python Earth Engine worker for real-imagery analysis.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy env + fill in values (see below)
cp .env.example .env.local

# 3. One-shot setup (migrations + demo parcels + queue fixture)
npm run db:setup

# 4. (Optional) load real PJM grid from HIFLD — takes 5-15 min
npm run db:seed:hifld

# 5. (Optional) start the Earth Engine Python worker
#    Node falls back to deterministic stubs if this isn't running.
python -m pip install -r workers/requirements.txt
npm run worker:earth-engine

# 6. Run the Next.js app
npm run dev
# → http://localhost:3000
```

### npm scripts

| Script | Purpose |
|--------|---------|
| `dev` / `build` / `start` | Next.js lifecycle |
| `typecheck` | `tsc --noEmit` (strict, zero errors) |
| `test` | `node --test` over scoring engine (10 tests) |
| `db:migrate` | Apply `lib/db/migrations/*.sql` (idempotent, PostGIS + pg_trgm) |
| `db:seed:demo` | 50 demo parcels + cold-start substations + initial scores |
| `db:seed:hifld` | Real HIFLD substations + lines for PJM states |
| `db:seed:queue` | PJM queue from `data/raw/pjm-queue.csv` (or shipped fixture) |
| `db:seed:all` | demo + hifld + queue |
| `db:setup` | `db:migrate` + `db:seed:demo` + `db:seed:queue` (one-shot dev) |
| `worker:earth-engine` | Start the FastAPI Earth Engine worker |

## Environment variables

| Key | Purpose | Required for |
|-----|---------|--------------|
| `DATABASE_URL` | Neon Postgres (must have `postgis` + `pg_trgm`) | everything |
| `ANTHROPIC_API_KEY` | Claude orchestrator + site briefs | agent, brief |
| `GEMINI_API_KEY` | Multimodal satellite imagery | imagery analysis |
| `MAPTILER_API_KEY` | Basemap (satellite hybrid) | map |
| `NEXT_PUBLIC_MAPTILER_API_KEY` | Client-side base style | map |
| `GOOGLE_MAPS_API_KEY` | Optional alt basemap + static tiles | — |
| `GEE_SERVICE_ACCOUNT_JSON` | Earth Engine auth (path OR inline JSON) | Earth Engine worker |
| `EARTH_ENGINE_WORKER_URL` | Defaults to `http://127.0.0.1:8787` | talking to EE worker |
| `ADMIN_API_KEY` | Gate the CSV import route | `/api/sites/import` |

The app runs without any of the keys — the UI renders with empty data, the
agent returns a stub response, and Earth Engine results are deterministic
placeholders. Wire the keys to light up each feature.

## Scoring model

Deterministic 0–100 score broken down as:

- **Power (40)** — substation proximity (15), transmission proximity (10), highest nearby voltage (15)
- **Network (15)** — distance to nearest PJM peering metro (proxy until fiber ingest)
- **Land (20)** — acres, price/acre, zoning fit
- **Risk (15, deductions)** — unknown flood, unknown zoning, unknown fiber, no broker, under 50 ac
- **Queue (10)** — congestion around POI substation

Estimated MW tier (labels only, **never** confirmed capacity):

| Total | Tier | Label |
|-------|------|-------|
| < 35 | 0 | Not suitable |
| 35–49 | 1 | 5–25 MW possible |
| 50–64 | 2 | 25–75 MW possible |
| 65–77 | 3 | 75–150 MW possible |
| 78–89 | 4 | 150–300 MW candidate |
| 90+ | 5 | 300 MW+ candidate |

Every UI element showing capacity carries this disclaimer:
> *Estimated suitability based on public data. Actual available capacity requires utility confirmation and ISO interconnection study.*

## Architecture

```
Next.js 14 App Router
 ├─ app/page.tsx           Dashboard (filters · map · site detail · ranked table · agent)
 ├─ app/agent/page.tsx     Dedicated agent route
 ├─ app/api/
 │   ├─ layers/{substations,transmission-lines,queue}   GeoJSON endpoints
 │   ├─ sites[/…]          List, get, score, satellite-analyze, analyze (SSE), export-pdf
 │   ├─ sites/import       CSV bulk import (admin-key gated)
 │   ├─ agent/query        Streaming agent orchestrator
 │   └─ saved-searches     Persisted filter sets
 ├─ components/            Header · FilterPanel · MapView · SiteDetail · RankedTable · AgentChat · ScoreBreakdown
 ├─ lib/
 │   ├─ db/                Drizzle schema + SQL migrations (PostGIS)
 │   ├─ scoring.ts         Deterministic 100-pt score
 │   ├─ sites.ts           PostGIS site/context queries
 │   ├─ agent/             Tool definitions + orchestrator loop (8 tools, ≤15 steps)
 │   ├─ anthropic.ts       Claude Opus 4.7 client
 │   ├─ gemini.ts          Gemini 2.5 Pro client
 │   ├─ gemini-imagery.ts  Multimodal imagery analysis
 │   ├─ earth-engine.ts    Python-worker client (stubs if worker is down)
 │   ├─ geo.ts             PJM states, centroids, peering metros
 │   ├─ pdf/site-report.tsx  @react-pdf/renderer investor brief
 │   └─ types.ts           Shared types
 ├─ scripts/
 │   ├─ migrate.ts         Applies lib/db/migrations/*.sql
 │   ├─ ingest-hifld.ts    HIFLD substations + transmission lines (paginated)
 │   ├─ ingest-pjm-queue.ts  PJM queue CSV parser + fuzzy geocoding
 │   └─ seed-demo.ts       50 demo parcels + cold-start substations
 └─ workers/earth-engine.py  FastAPI service wrapping ee: slope, DEM, NDVI, NLCD, thumbnails
```

## Agent

`POST /api/agent/query` with `{ "query": "…" }` returns an SSE stream:

```
event: plan         { text: "Looking for 150+ acre PJM parcels…" }
event: tool_call    { step: 1, tool: "search_parcels", input: {…} }
event: tool_result  { step: 1, output: [...] , durationMs: 312 }
event: tool_call    { step: 2, tool: "lookup_queue_activity", … }
event: tool_result  …
event: final        { text: "…", trace: [...] }
```

Tools: `search_parcels`, `lookup_substation`, `lookup_queue_activity`,
`score_site`, `fetch_satellite_analysis`, `analyze_imagery`,
`compare_sites`, `generate_site_memo`. Hard cap of 15 tool-call steps.

## What's real vs. stubbed out of the box

| Layer | Real | Stubbed |
|-------|------|---------|
| Substations + lines | HIFLD ArcGIS (PJM states) | 12 demo substations if cold |
| Queue | PJM CSV at `data/raw/pjm-queue.csv` | 20-row fixture |
| Parcels | CSV import at `/api/sites/import` | 50 demo parcels (`is_demo=true`) |
| Scoring | Deterministic from PostGIS queries | — |
| Brief / agent | Claude Opus 4.7 (streaming) | Static fallback text |
| Satellite analysis | Earth Engine (NED, NLCD, Sentinel-2) | Deterministic pseudo-random from lat/lng |
| Imagery reasoning | Gemini 2.5 Pro multimodal | Canned finding set |
| PDF | `@react-pdf/renderer` | — |

## Roadmap

- **Week 2** — ERCOT + MISO ingestion, Regrid parcels API
- **Week 3** — FEMA flood, USGS slope, PeeringDB fiber, IRP scraping
- **Week 4** — Saved-search email alerts, broker outreach automation, white-label PDF

In parallel: apply for **Google Earth AI Geospatial Reasoning Trusted Tester** and swap that in for the custom orchestrator once approved.

## Status & quality bar

- **TypeScript strict** — `tsc --noEmit` passes with zero errors
- **Unit tests** — `npm test` runs 10 assertions over the scoring engine
- **CI** — `.github/workflows/ci.yml` runs typecheck + test + build on push and PR
- **Production build** — `npm run build` passes; 14 routes registered
- **Health endpoint** — `GET /api/health` returns the configured/reachable status of every dependency; the dashboard surfaces gaps via a `SetupBanner`

## Trusted Tester upgrade path

See [`docs/trusted-tester-application.md`](docs/trusted-tester-application.md) for the application playbook and the upgrade map: when Google Earth AI Geospatial Reasoning + Remote Sensing Foundation Models reach Trusted Tester, three files (`lib/agent/orchestrator.ts`, `lib/gemini-imagery.ts`, `workers/earth-engine.py`) absorb the swap without touching the UI, scoring, or schema.

## License

Proprietary — see [LICENSE](LICENSE).
