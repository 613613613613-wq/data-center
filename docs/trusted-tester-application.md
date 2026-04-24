# Google Earth AI — Trusted Tester Application Notes

PowerSite AI is built to swap in Google's **Geospatial Reasoning agent** and
**Remote Sensing Foundation Models** the moment they reach Trusted Tester
access. This document is the application playbook: who to apply, what to
say, and how the architecture absorbs the upgrade.

## Apply here

- Public form: <https://blog.google/technology/ai/google-earth-ai/>
- Direct contact (Google Public Sector / Earth AI): your Google rep, or via
  the form above.

Approval is typically 4–8 weeks. Apply on day 1.

## How to frame the application

Trusted Tester is hungry for **commercial use cases beyond crisis response**.
Lead with concrete numbers and lean on PJM as a wedge:

> PowerSite AI is a data center site-selection platform serving developers
> active in the PJM interconnection queue (\$X billion in committed capex
> across 2025–2028). We have indexed N substations, M transmission line
> segments, and the full PJM queue, and we score parcels against power /
> network / land / risk dimensions today. Geospatial Reasoning would replace
> our custom orchestrator with a more capable sub-agent for queries like:
>
>   *"Find me 200MW parcels within PJM with < 5yr queue position near dark
>   fiber, factoring slope, flood, and current land cover."*
>
> Remote Sensing Foundation Models would let us extract permitting-relevant
> features — existing structures, recent earthwork, transmission rights of
> way — from public Sentinel-2 / NAIP tiles, replacing single-pass
> Gemini-2.5 multimodal calls.

Tie each request to user impact and revenue.

## What to ask for

| Ask | Why |
|-----|-----|
| Geospatial Reasoning agent API | Native multi-modal multi-source reasoning — one call replaces our 8-tool orchestrator |
| Remote Sensing Foundation Models | Object detection + semantic segmentation on Sentinel/Landsat/NAIP for permitting features |
| Earth Engine commercial-tier quota uplift | Production-rate analysis without throttling |
| Aerial View API early access if expanded | Visual context for site briefs |

## How the architecture absorbs the upgrade

When approved, swap these layers without touching the rest of the system:

1. **`lib/agent/orchestrator.ts`** — replace the inner agent loop with a single
   Geospatial Reasoning request. Keep the local tool list as fallbacks.
   Streaming events stay the same shape.
2. **`lib/gemini-imagery.ts`** — swap `analyzeImagery` to call the Remote
   Sensing Foundation Model endpoint. Output shape stays identical.
3. **`workers/earth-engine.py`** — keep, but route heavy classification to
   the Foundation Model endpoint instead of computing NDVI/slope ad-hoc.

Because each capability is wrapped behind a single function with a typed
return, the UI, scoring engine, and database stay untouched.

## Data sources we already index

Used in the application to demonstrate seriousness:

- **HIFLD** Electric Substations + Transmission Lines (PJM states)
- **PJM** Interconnection Queue (monthly CSV)
- **NLCD 2021** Land Cover (US)
- **USGS / NED** 10m DEM
- **Sentinel-2 SR Harmonized** (last-90-days, <10% cloud)
- **PeeringDB** (network proxy)

## Status

- [ ] Application submitted: __ / __ / 26
- [ ] Acknowledgment received
- [ ] Trusted Tester access granted
- [ ] Geospatial Reasoning swap shipped
- [ ] Remote Sensing FM swap shipped
