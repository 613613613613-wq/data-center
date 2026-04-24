/**
 * Deterministic 100-point site scoring + estimated MW tier.
 *
 * Inputs:
 *   - Distance to nearest substation (miles)
 *   - Distance to nearest transmission line (miles)
 *   - Highest nearby voltage (kV) within 5 miles
 *   - Acres
 *   - Price per acre (USD)
 *   - Zoning
 *   - Queue density nearby (sum of active MW within 5 miles of POI)
 *   - Known/unknown flags for risk deductions
 *
 * Scores never claim confirmed capacity. Output includes tier + confidence.
 */
import type { ScoreBreakdown } from "./types";

export type ScoreInputs = {
  substationMiles: number | null;
  transmissionMiles: number | null;
  highestVoltageKv: number | null;
  acres: number | null;
  pricePerAcre: number | null;
  zoning: string | null;
  nearestPeeringMiles: number | null;
  queueDensityMw: number; // active MW within 5mi of POI
  queueStatus?: "cleared" | "active-moving" | "congested" | "frozen" | "unknown";
  knowFlood: boolean;
  knowZoning: boolean;
  knowFiber: boolean;
  hasBrokerContact: boolean;
};

const milesPoints = (m: number | null, ladder: [number, number][]): number => {
  if (m == null || !Number.isFinite(m)) return 0;
  for (const [maxMi, pts] of ladder) {
    if (m <= maxMi) return pts;
  }
  return 0;
};

const voltagePoints = (kv: number | null): number => {
  if (kv == null) return 0;
  if (kv >= 500) return 15;
  if (kv >= 345) return 12;
  if (kv >= 230) return 9;
  if (kv >= 138) return 6;
  if (kv >= 69) return 3;
  return 0;
};

const acresPoints = (a: number | null): number => {
  if (a == null) return 0;
  if (a >= 300) return 10;
  if (a >= 150) return 8;
  if (a >= 75) return 5;
  if (a >= 25) return 2;
  return 0;
};

const ppaPoints = (p: number | null): number => {
  if (p == null) return 0;
  if (p < 25_000) return 5;
  if (p < 50_000) return 3;
  if (p < 100_000) return 1;
  return 0;
};

const zoningPoints = (z: string | null): number => {
  if (!z) return 0;
  const Z = z.toLowerCase();
  if (/(industrial|m1|m2|heavy)/.test(Z)) return 5;
  if (/(ag|agriculture|rural)/.test(Z)) return 3;
  if (/(commercial)/.test(Z)) return 2;
  return 1;
};

const peeringPoints = (m: number | null): number => {
  if (m == null) return 5; // unknown — give partial credit
  if (m <= 25) return 15;
  if (m <= 75) return 12;
  if (m <= 150) return 8;
  if (m <= 300) return 5;
  return 2;
};

const queueScore = (mw: number, status: ScoreInputs["queueStatus"]): number => {
  if (status === "cleared") return 10;
  if (status === "active-moving") return 5;
  if (status === "congested") return 0;
  if (status === "frozen") return -5;
  if (mw < 100) return 8;
  if (mw < 500) return 4;
  if (mw < 1500) return 1;
  return -3;
};

export const tierFor = (total: number): number => {
  if (total < 35) return 0;
  if (total < 50) return 1;
  if (total < 65) return 2;
  if (total < 78) return 3;
  if (total < 90) return 4;
  return 5;
};

export const tierLabel = (tier: number): string => {
  switch (tier) {
    case 0: return "Not suitable";
    case 1: return "5–25 MW possible";
    case 2: return "25–75 MW possible";
    case 3: return "75–150 MW possible";
    case 4: return "150–300 MW candidate";
    case 5: return "300 MW+ candidate";
    default: return "Unknown";
  }
};

export const tierDisclaimer =
  "Estimated suitability based on public data. Actual available capacity requires utility confirmation and ISO interconnection study.";

export function scoreSite(input: ScoreInputs): ScoreBreakdown {
  // POWER (40)
  const subPts = milesPoints(input.substationMiles, [
    [1, 15],
    [3, 10],
    [5, 6]
  ]);
  const linePts = milesPoints(input.transmissionMiles, [
    [1, 10],
    [3, 7],
    [5, 4]
  ]);
  const voltPts = voltagePoints(input.highestVoltageKv);
  const power = subPts + linePts + voltPts;

  // NETWORK (15) — using peering ladder
  const network = peeringPoints(input.nearestPeeringMiles);

  // LAND (20)
  const acres = acresPoints(input.acres);
  const ppa = ppaPoints(input.pricePerAcre);
  const zoning = zoningPoints(input.zoning);
  const land = acres + ppa + zoning;

  // RISK (15, deductions)
  let risk = 15;
  const deductions: { reason: string; amount: number }[] = [];
  if (!input.knowFlood) {
    risk -= 5;
    deductions.push({ reason: "Unknown flood status", amount: 5 });
  }
  if (!input.knowZoning) {
    risk -= 3;
    deductions.push({ reason: "Unknown zoning", amount: 3 });
  }
  if (!input.knowFiber) {
    risk -= 3;
    deductions.push({ reason: "Unknown fiber proximity", amount: 3 });
  }
  if (!input.hasBrokerContact) {
    risk -= 2;
    deductions.push({ reason: "No broker contact", amount: 2 });
  }
  if ((input.acres ?? 0) < 50) {
    risk -= 2;
    deductions.push({ reason: "Parcel under 50 acres", amount: 2 });
  }
  risk = Math.max(0, risk);

  // QUEUE INTEL (10)
  const queue = queueScore(input.queueDensityMw, input.queueStatus);

  const total = Math.max(0, Math.min(100, power + network + land + risk + queue));
  const tier = tierFor(total);

  // Confidence is qualitative — high when most "know*" flags are true and
  // power is mature, otherwise medium/low.
  const known = [input.knowFlood, input.knowZoning, input.knowFiber, input.hasBrokerContact].filter(Boolean).length;
  const confidence: "low" | "medium" | "high" = known >= 3 ? "high" : known >= 2 ? "medium" : "low";

  return {
    power: {
      points: power,
      substationProximity: { points: subPts, distanceMiles: input.substationMiles },
      transmissionProximity: { points: linePts, distanceMiles: input.transmissionMiles },
      voltage: { points: voltPts, voltageKv: input.highestVoltageKv }
    },
    network: { points: network, nearestPeeringMiles: input.nearestPeeringMiles },
    land: {
      points: land,
      acres: { points: acres, value: input.acres },
      pricePerAcre: { points: ppa, value: input.pricePerAcre },
      zoningFit: { points: zoning, zoning: input.zoning }
    },
    risk: { points: risk, deductions },
    queue: { points: queue, densityNearbyMw: input.queueDensityMw },
    total,
    tier,
    confidence
  };
}
