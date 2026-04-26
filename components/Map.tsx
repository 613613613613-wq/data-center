"use client";

import { useEffect, useMemo, useRef } from "react";
import maplibregl, { Map as MLMap } from "maplibre-gl";
import type { Site } from "@/lib/types";
import { voltageColor, scoreColor } from "@/lib/utils";
import { PJM_CENTER } from "@/lib/geo";

// Free OSM raster fallback used when NEXT_PUBLIC_MAPTILER_API_KEY isn't set.
// Keeps the dashboard usable without any third-party signup.
const OSM_RASTER_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: [
        "https://a.tile.openstreetmap.org/{z}/{x}/{y}.png",
        "https://b.tile.openstreetmap.org/{z}/{x}/{y}.png",
        "https://c.tile.openstreetmap.org/{z}/{x}/{y}.png"
      ],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors"
    }
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf"
};

type SubFeature = {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { id: number; name: string; voltage_kv: number | null; owner?: string | null };
};
type LineFeature = {
  type: "Feature";
  geometry: { type: "LineString"; coordinates: [number, number][] };
  properties: { id: number; voltage_kv: number | null };
};

export function MapView({
  sites,
  substations,
  lines,
  queue,
  selectedId,
  onSelect,
  showQueue
}: {
  sites: Site[];
  substations: { type: "FeatureCollection"; features: SubFeature[] } | null;
  lines: { type: "FeatureCollection"; features: LineFeature[] } | null;
  queue: { type: "FeatureCollection"; features: { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: { mw: number } }[] } | null;
  selectedId: number | null;
  onSelect: (id: number) => void;
  showQueue: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);

  // Build parcel feature collection.
  const parcelFc = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: sites.map((s) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [s.lng, s.lat] as [number, number] },
        properties: {
          id: s.id,
          name: s.name,
          acres: s.acres,
          score: s.score?.total ?? 0,
          color: scoreColor(s.score?.total ?? 0)
        }
      }))
    }),
    [sites]
  );

  // Initialize map once.
  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const key = process.env.NEXT_PUBLIC_MAPTILER_API_KEY;
    const style: maplibregl.StyleSpecification | string = key
      ? `https://api.maptiler.com/maps/hybrid/style.json?key=${key}`
      : OSM_RASTER_STYLE;
    const map = new maplibregl.Map({
      container: ref.current,
      style,
      center: [PJM_CENTER.lng, PJM_CENTER.lat],
      zoom: 5.2
    });
    mapRef.current = map;

    map.on("load", () => {
      map.addSource("parcels", { type: "geojson", data: parcelFc });
      map.addSource("substations", {
        type: "geojson",
        data: substations ?? { type: "FeatureCollection", features: [] }
      });
      map.addSource("lines", {
        type: "geojson",
        data: lines ?? { type: "FeatureCollection", features: [] }
      });
      map.addSource("queue", {
        type: "geojson",
        data: queue ?? { type: "FeatureCollection", features: [] }
      });

      // Transmission lines
      map.addLayer({
        id: "lines-layer",
        type: "line",
        source: "lines",
        paint: {
          "line-color": [
            "case",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 500], "#7c3aed",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 345], "#dc2626",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 230], "#f59e0b",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 138], "#10b981",
            "#3b82f6"
          ],
          "line-width": [
            "interpolate", ["linear"], ["coalesce", ["get", "voltage_kv"], 69],
            69, 0.5,
            138, 1.2,
            230, 2,
            345, 3,
            500, 4
          ],
          "line-opacity": 0.7
        }
      });

      // Substations
      map.addLayer({
        id: "substations-layer",
        type: "circle",
        source: "substations",
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["coalesce", ["get", "voltage_kv"], 0],
            0, 3, 138, 4, 230, 6, 345, 8, 500, 10
          ],
          "circle-color": [
            "case",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 500], "#7c3aed",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 345], "#dc2626",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 230], "#f59e0b",
            [">=", ["coalesce", ["get", "voltage_kv"], 0], 138], "#10b981",
            "#3b82f6"
          ],
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 1
        }
      });

      // Queue heatmap
      map.addLayer({
        id: "queue-heat",
        type: "heatmap",
        source: "queue",
        layout: { visibility: showQueue ? "visible" : "none" },
        paint: {
          "heatmap-weight": ["interpolate", ["linear"], ["get", "mw"], 0, 0, 500, 1],
          "heatmap-radius": 30,
          "heatmap-intensity": 1,
          "heatmap-opacity": 0.7
        }
      });

      // Parcels
      map.addLayer({
        id: "parcels-layer",
        type: "circle",
        source: "parcels",
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["get", "score"],
            0, 5, 50, 8, 80, 12, 100, 16
          ],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-opacity": 0.9
        }
      });

      map.on("click", "parcels-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const id = Number(f.properties?.id);
        onSelect(id);
      });
      map.on("mouseenter", "parcels-layer", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "parcels-layer", () => (map.getCanvas().style.cursor = ""));

      // Substation popup
      map.on("click", "substations-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const { name, voltage_kv, owner } = f.properties as Record<string, string>;
        new maplibregl.Popup({ offset: 6 })
          .setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates)
          .setHTML(
            `<div style="padding:6px 8px"><div style="font-weight:700">${name}</div>
             <div style="font-size:11px;opacity:0.8">${voltage_kv ?? "?"} kV${owner ? " · " + owner : ""}</div></div>`
          )
          .addTo(map);
      });
    });

    return () => { map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update data sources.
  useEffect(() => {
    const m = mapRef.current;
    const src = m?.getSource("parcels") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(parcelFc);
  }, [parcelFc]);
  useEffect(() => {
    const m = mapRef.current;
    const src = m?.getSource("substations") as maplibregl.GeoJSONSource | undefined;
    if (src && substations) src.setData(substations);
  }, [substations]);
  useEffect(() => {
    const m = mapRef.current;
    const src = m?.getSource("lines") as maplibregl.GeoJSONSource | undefined;
    if (src && lines) src.setData(lines);
  }, [lines]);
  useEffect(() => {
    const m = mapRef.current;
    const src = m?.getSource("queue") as maplibregl.GeoJSONSource | undefined;
    if (src && queue) src.setData(queue);
  }, [queue]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !m.getLayer("queue-heat")) return;
    m.setLayoutProperty("queue-heat", "visibility", showQueue ? "visible" : "none");
  }, [showQueue]);

  // Fly to selected.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || selectedId == null) return;
    const s = sites.find((x) => x.id === selectedId);
    if (s) m.flyTo({ center: [s.lng, s.lat], zoom: 10, essential: true });
  }, [selectedId, sites]);

  // Silence voltageColor unused warning — used via inline JS fallback logic.
  void voltageColor;

  return <div ref={ref} className="h-full w-full" />;
}
