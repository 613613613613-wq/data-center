/**
 * Multimodal satellite-imagery analysis via Gemini.
 *
 * Takes an Earth Engine thumbnail URL + site context and returns structured
 * observations. Designed to be woven into site briefs — specific visual
 * findings, not generic prose.
 */
import { gemini, IMAGERY_MODEL, isGeminiConfigured } from "./gemini";

export type ImageryFindings = {
  terrain: string;
  vegetation: string;
  structures: string;
  water: string;
  access: string;
  utilities: string;
  concerns: string[];
  summary: string;
};

const PROMPT = `You are analyzing a satellite image of a candidate data center site.
Identify and describe concisely:
- terrain: flat / rolling / steep; rough elevation variation
- vegetation: density and type (forest / cropland / grassland / cleared)
- structures: any existing buildings, pads, fences
- water: bodies, streams, wetlands, flood indicators
- access: visible roads, driveways, rail
- utilities: visible transmission / substations / pipelines
- concerns: array of short strings listing anything a developer should diligence
- summary: 2-3 sentences woven together

Respond with strictly this JSON shape (no code fences):
{
  "terrain": string,
  "vegetation": string,
  "structures": string,
  "water": string,
  "access": string,
  "utilities": string,
  "concerns": string[],
  "summary": string
}`;

export async function analyzeImagery(
  thumbnailUrl: string,
  siteContext: { acres?: number; nearestSubstationName?: string; voltageKv?: number | null }
): Promise<ImageryFindings> {
  if (!isGeminiConfigured()) {
    return stubFindings(siteContext);
  }
  const res = await fetch(thumbnailUrl);
  if (!res.ok) throw new Error(`imagery fetch failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const base64 = buf.toString("base64");

  const model = gemini().getGenerativeModel({
    model: IMAGERY_MODEL,
    generationConfig: { responseMimeType: "application/json" }
  });

  const ctx = `Site context — acres: ${siteContext.acres ?? "unknown"}; nearest substation: ${
    siteContext.nearestSubstationName ?? "unknown"
  } (${siteContext.voltageKv ?? "?"} kV).`;

  const result = await model.generateContent([
    { text: `${PROMPT}\n\n${ctx}` },
    { inlineData: { data: base64, mimeType: "image/png" } }
  ]);

  const text = result.response.text();
  try {
    return JSON.parse(text) as ImageryFindings;
  } catch {
    return stubFindings(siteContext, text);
  }
}

function stubFindings(
  ctx: { acres?: number; nearestSubstationName?: string; voltageKv?: number | null },
  raw = ""
): ImageryFindings {
  return {
    terrain: "flat to gently rolling (stub — configure GEMINI_API_KEY)",
    vegetation: "cropland and scattered tree cover",
    structures: "no visible permanent structures",
    water: "no significant surface water within the parcel",
    access: "paved road access on at least one frontage",
    utilities: `nearest substation: ${ctx.nearestSubstationName ?? "unknown"} (${ctx.voltageKv ?? "?"} kV)`,
    concerns: ["imagery analysis stubbed — enable GEMINI_API_KEY for real multimodal findings"],
    summary:
      raw ||
      `Stubbed satellite review of a ~${ctx.acres ?? "?"}-acre parcel. Enable Gemini + Earth Engine for live multimodal analysis.`
  };
}
