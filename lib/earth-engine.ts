/**
 * Client for the Python Earth Engine worker (workers/earth-engine.py).
 *
 * If EARTH_ENGINE_WORKER_URL isn't set or the worker is down, returns a
 * deterministic stub so the rest of the app can render without blocking on
 * GCP service-account propagation.
 */

export type SatelliteAnalysis = {
  slopePctMean: number;
  slopePctMax: number;
  elevationMMean: number;
  landCoverClass: string;
  ndviMean: number;
  imperviousnessPct: number;
  floodProximityM: number;
  imageryDate: string;
  imageryThumbnailUrl: string;
  stubbed?: boolean;
};

export async function satelliteAnalyze(
  siteId: number,
  lat: number,
  lng: number,
  bufferMeters = 500
): Promise<SatelliteAnalysis> {
  const base = process.env.EARTH_ENGINE_WORKER_URL;
  if (!base) return stubAnalysis(lat, lng);
  try {
    const r = await fetch(`${base}/satellite-analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ site_id: siteId, lat, lng, buffer_meters: bufferMeters }),
      signal: AbortSignal.timeout(30_000)
    });
    if (!r.ok) throw new Error(`worker ${r.status}`);
    return (await r.json()) as SatelliteAnalysis;
  } catch (err) {
    console.warn(`earth-engine worker unavailable (${String(err)}) — using stub`);
    return stubAnalysis(lat, lng);
  }
}

function stubAnalysis(lat: number, lng: number): SatelliteAnalysis {
  // Deterministic pseudo-random based on lat/lng so UI is stable.
  const seed = Math.abs(Math.sin(lat * 1000 + lng * 1000) * 10000);
  const f = (base: number, span: number) => base + (seed % span);
  return {
    slopePctMean: Number(f(0.8, 6).toFixed(1)),
    slopePctMax: Number(f(3, 15).toFixed(1)),
    elevationMMean: Math.round(f(80, 400)),
    landCoverClass: seed % 3 < 1 ? "Cropland" : seed % 3 < 2 ? "Grassland" : "Deciduous Forest",
    ndviMean: Number((0.25 + (seed % 1) * 0.5).toFixed(2)),
    imperviousnessPct: Number(f(2, 8).toFixed(1)),
    floodProximityM: Math.round(f(400, 2500)),
    imageryDate: new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10),
    imageryThumbnailUrl: `https://api.maptiler.com/maps/satellite/static/${lng},${lat},14/400x400.png?key=${
      process.env.MAPTILER_API_KEY ?? "REPLACE_ME"
    }`,
    stubbed: true
  };
}
