// Shared types used by API + frontend.

export const PJM_STATES = [
  "NJ", "PA", "VA", "MD", "DE", "OH", "WV", "KY", "NC", "DC", "IL", "IN", "MI"
] as const;
export type PJMState = (typeof PJM_STATES)[number];

export type Filters = {
  states?: string[];
  minAcres?: number;
  maxPrice?: number;
  maxDistanceToSubstation?: number; // miles
  maxDistanceToLine?: number;       // miles
  minVoltage?: number;              // kV
  minScore?: number;
  queueDensityMax?: number;         // 0..n
  bbox?: [number, number, number, number]; // [minLng,minLat,maxLng,maxLat]
};

export type ScoreBreakdown = {
  power: {
    points: number;
    substationProximity: { points: number; distanceMiles: number | null };
    transmissionProximity: { points: number; distanceMiles: number | null };
    voltage: { points: number; voltageKv: number | null };
  };
  network: { points: number; nearestPeeringMiles: number | null };
  land: {
    points: number;
    acres: { points: number; value: number | null };
    pricePerAcre: { points: number; value: number | null };
    zoningFit: { points: number; zoning: string | null };
  };
  risk: { points: number; deductions: { reason: string; amount: number }[] };
  queue: { points: number; densityNearbyMw: number };
  total: number;
  tier: number;
  confidence: "low" | "medium" | "high";
};

export type Site = {
  id: number;
  name: string;
  city?: string;
  state: string;
  county?: string;
  acres: number;
  price?: number;
  pricePerAcre?: number;
  zoning?: string;
  brokerName?: string;
  brokerPhone?: string;
  brokerEmail?: string;
  source: string;
  isDemo: boolean;
  lng: number;
  lat: number;
  score?: ScoreBreakdown;
};

export type AgentToolCall = {
  step: number;
  tool: string;
  input: Record<string, unknown>;
  output?: unknown;
  durationMs?: number;
};

export type AgentMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; trace?: AgentToolCall[] };

export const VOLTAGE_BUCKETS = [69, 138, 230, 345, 500] as const;
