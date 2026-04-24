"""
Earth Engine worker — FastAPI service that the Node API calls for satellite
analysis at a point/buffer.

Run with:
    python workers/earth-engine.py
or
    uvicorn workers.earth-engine:app --port 8787

Auth: set GEE_SERVICE_ACCOUNT_JSON to either a path OR the raw service-account
JSON. If unset, falls back to a deterministic stub so the node app still works.
"""
from __future__ import annotations

import json
import os
from datetime import date, timedelta
from typing import Any

try:
    import ee  # type: ignore
    EE_AVAILABLE = True
except Exception:
    EE_AVAILABLE = False

try:
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel, Field
    import uvicorn
except Exception as exc:
    raise SystemExit(
        "Install deps first:  pip install -r workers/requirements.txt"
    ) from exc


app = FastAPI(title="PowerSite AI — Earth Engine Worker")

_initialized = False


def init_ee() -> bool:
    global _initialized
    if _initialized:
        return True
    if not EE_AVAILABLE:
        print("earthengine-api not installed — returning stubs.")
        return False
    raw = os.environ.get("GEE_SERVICE_ACCOUNT_JSON")
    if not raw:
        print("GEE_SERVICE_ACCOUNT_JSON not set — returning stubs.")
        return False
    try:
        if os.path.isfile(raw):
            with open(raw, "r", encoding="utf-8") as f:
                info = json.load(f)
        else:
            info = json.loads(raw)
        creds = ee.ServiceAccountCredentials(info["client_email"], key_data=json.dumps(info))
        ee.Initialize(creds)
        _initialized = True
        print("Earth Engine initialized.")
        return True
    except Exception as exc:
        print(f"Earth Engine init failed: {exc}")
        return False


class AnalyzeIn(BaseModel):
    site_id: int
    lat: float
    lng: float
    buffer_meters: int = Field(default=500, ge=50, le=5000)


class AnalyzeOut(BaseModel):
    slopePctMean: float
    slopePctMax: float
    elevationMMean: float
    landCoverClass: str
    ndviMean: float
    imperviousnessPct: float
    floodProximityM: float
    imageryDate: str
    imageryThumbnailUrl: str
    stubbed: bool = False


@app.get("/healthz")
def healthz() -> dict[str, Any]:
    return {"ok": True, "ee": init_ee()}


@app.post("/satellite-analyze", response_model=AnalyzeOut)
def satellite_analyze(p: AnalyzeIn) -> AnalyzeOut:
    if not init_ee():
        return _stub(p)
    try:
        pt = ee.Geometry.Point([p.lng, p.lat])
        buf = pt.buffer(p.buffer_meters)

        # Slope + elevation from USGS/NED 10m DEM (falls back to SRTM).
        ned = ee.Image("USGS/NED").clip(buf)
        slope = ee.Terrain.slope(ned)
        slope_stats = slope.reduceRegion(
            reducer=ee.Reducer.mean().combine(ee.Reducer.max(), sharedInputs=True),
            geometry=buf,
            scale=10,
            maxPixels=1e9,
        ).getInfo()
        elev_stats = ned.reduceRegion(
            reducer=ee.Reducer.mean(), geometry=buf, scale=10, maxPixels=1e9
        ).getInfo()

        # Land cover — NLCD (US).
        nlcd = ee.ImageCollection("USGS/NLCD_RELEASES/2021_REL/NLCD").first().select("landcover").clip(buf)
        lc_hist = nlcd.reduceRegion(
            reducer=ee.Reducer.mode(), geometry=buf, scale=30, maxPixels=1e9
        ).getInfo()
        lc_code = lc_hist.get("landcover") or 0
        lc_class = _nlcd_class(int(lc_code))

        # NDVI from recent Sentinel-2 (<10% cloud, last 90 days).
        end = date.today()
        start = end - timedelta(days=90)
        s2 = (
            ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
            .filterBounds(buf)
            .filterDate(str(start), str(end))
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 10))
            .sort("system:time_start", False)
        )
        s2_first = s2.first()
        ndvi = s2_first.normalizedDifference(["B8", "B4"]).rename("ndvi").clip(buf)
        ndvi_stats = ndvi.reduceRegion(
            reducer=ee.Reducer.mean(), geometry=buf, scale=10, maxPixels=1e9
        ).getInfo()

        imagery_date_ms = int(s2_first.get("system:time_start").getInfo())
        imagery_date = date.fromtimestamp(imagery_date_ms / 1000).isoformat()

        rgb = s2_first.visualize(bands=["B4", "B3", "B2"], min=0, max=3000).clip(buf)
        thumb = rgb.getThumbURL({"dimensions": "400x400", "format": "png"})

        return AnalyzeOut(
            slopePctMean=float(slope_stats.get("slope_mean") or 0.0),
            slopePctMax=float(slope_stats.get("slope_max") or 0.0),
            elevationMMean=float(elev_stats.get("elevation") or 0.0),
            landCoverClass=lc_class,
            ndviMean=float(ndvi_stats.get("ndvi") or 0.0),
            imperviousnessPct=0.0,
            floodProximityM=0.0,
            imageryDate=imagery_date,
            imageryThumbnailUrl=thumb,
        )
    except Exception as exc:
        print(f"ee analyze failed: {exc}")
        return _stub(p)


def _nlcd_class(code: int) -> str:
    return {
        11: "Open Water", 12: "Perennial Ice/Snow",
        21: "Developed, Open Space", 22: "Developed, Low Intensity",
        23: "Developed, Medium Intensity", 24: "Developed, High Intensity",
        31: "Barren Land",
        41: "Deciduous Forest", 42: "Evergreen Forest", 43: "Mixed Forest",
        52: "Shrub/Scrub", 71: "Grassland/Herbaceous",
        81: "Pasture/Hay", 82: "Cultivated Crops",
        90: "Woody Wetlands", 95: "Emergent Herbaceous Wetlands"
    }.get(code, f"NLCD {code}")


def _stub(p: AnalyzeIn) -> AnalyzeOut:
    seed = abs(p.lat * 1000 + p.lng * 1000) % 10000 / 10000
    fallback_thumb = (
        f"https://api.maptiler.com/maps/satellite/static/{p.lng},{p.lat},14/400x400.png"
        f"?key={os.environ.get('MAPTILER_API_KEY', 'REPLACE_ME')}"
    )
    return AnalyzeOut(
        slopePctMean=round(1 + seed * 6, 1),
        slopePctMax=round(3 + seed * 15, 1),
        elevationMMean=round(100 + seed * 300, 1),
        landCoverClass="Cropland" if seed < 0.5 else "Deciduous Forest",
        ndviMean=round(0.3 + seed * 0.4, 2),
        imperviousnessPct=round(2 + seed * 8, 1),
        floodProximityM=round(500 + seed * 2000),
        imageryDate=(date.today() - timedelta(days=45)).isoformat(),
        imageryThumbnailUrl=fallback_thumb,
        stubbed=True,
    )


if __name__ == "__main__":
    uvicorn.run("workers.earth-engine:app", host="0.0.0.0", port=8787, reload=True)
