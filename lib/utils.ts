import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const EARTH_R_MI = 3958.8;

/** Great-circle distance, miles. */
export function haversineMiles(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * EARTH_R_MI * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function fmtMiles(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return "—";
  return `${m.toFixed(1)} mi`;
}

export function fmtAcres(a: number | null | undefined): string {
  if (a == null) return "—";
  return `${Math.round(a).toLocaleString()} ac`;
}

export function fmtUsd(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}

export function scoreColor(score: number): string {
  if (score >= 85) return "#10b981";
  if (score >= 70) return "#84cc16";
  if (score >= 55) return "#eab308";
  if (score >= 40) return "#f97316";
  return "#ef4444";
}

export function voltageColor(kv: number | null | undefined): string {
  if (kv == null) return "#9ca3af";
  if (kv >= 500) return "#7c3aed";
  if (kv >= 345) return "#dc2626";
  if (kv >= 230) return "#f59e0b";
  if (kv >= 138) return "#10b981";
  return "#3b82f6";
}
