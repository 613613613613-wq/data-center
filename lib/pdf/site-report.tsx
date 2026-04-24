/**
 * Investor-grade PDF brief for a site.
 * Rendered via @react-pdf/renderer — server-side.
 */
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image as PdfImage
} from "@react-pdf/renderer";
import type { Site, ScoreBreakdown } from "@/lib/types";
import { tierLabel, tierDisclaimer } from "@/lib/scoring";
import type { SiteContext } from "@/lib/sites";
import type { SatelliteAnalysis } from "@/lib/earth-engine";

const colors = {
  primary: "#1e3a8a",
  accent: "#3b82f6",
  text: "#0f172a",
  muted: "#64748b",
  border: "#e2e8f0",
  bg: "#f8fafc",
  good: "#059669",
  warn: "#d97706",
  bad: "#dc2626"
};

const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10, color: colors.text, fontFamily: "Helvetica" },
  h1: { fontSize: 24, fontWeight: 700, color: colors.primary, marginBottom: 4 },
  h2: { fontSize: 14, fontWeight: 700, color: colors.primary, marginTop: 18, marginBottom: 6 },
  p: { marginBottom: 4, lineHeight: 1.5 },
  muted: { color: colors.muted, fontSize: 9 },
  badge: { padding: "3 6", backgroundColor: colors.primary, color: "white", fontSize: 10, fontWeight: 700 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.border, marginVertical: 8 },
  watermark: {
    position: "absolute", bottom: 20, left: 48, right: 48,
    color: colors.muted, fontSize: 8, textAlign: "center"
  },
  cell: { padding: 4, borderWidth: 0.5, borderColor: colors.border, flex: 1, fontSize: 9 },
  th: { backgroundColor: colors.bg, fontWeight: 700 }
});

export type SiteReportProps = {
  site: Site;
  score: ScoreBreakdown | null;
  context: SiteContext;
  satellite: SatelliteAnalysis | null;
  briefMd: string;
};

export function SiteReport({ site, score, context, satellite, briefMd }: SiteReportProps) {
  const total = score?.total ?? 0;
  const tier = score?.tier ?? 0;
  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <View>
          <Text style={styles.h1}>{site.name}</Text>
          <Text style={styles.muted}>
            {site.county ?? ""}, {site.state}
            {site.acres ? ` — ${Math.round(site.acres)} acres` : ""}
          </Text>
          <View style={styles.rule} />
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Text style={styles.badge}>Score {Math.round(total)}/100</Text>
            <Text style={styles.badge}>{`Tier ${tier} — ${tierLabel(tier)}`}</Text>
            {score?.confidence && (
              <Text style={styles.badge}>{score.confidence.toUpperCase()} confidence</Text>
            )}
          </View>
        </View>

        <Text style={styles.h2}>Executive Summary</Text>
        <Text style={styles.p}>
          {briefMd.split("\n").slice(0, 3).join(" ").slice(0, 900) ||
            "AI-generated brief unavailable — ensure ANTHROPIC_API_KEY is configured."}
        </Text>

        <Text style={styles.h2}>Power Infrastructure</Text>
        <View style={{ flexDirection: "row" }}>
          <Text style={[styles.cell, styles.th]}>Metric</Text>
          <Text style={[styles.cell, styles.th]}>Value</Text>
          <Text style={[styles.cell, styles.th]}>Score</Text>
        </View>
        {score && (
          <>
            <Row a="Substation distance" b={fmtMi(score.power.substationProximity.distanceMiles)} c={`${score.power.substationProximity.points} pts`} />
            <Row a="Transmission distance" b={fmtMi(score.power.transmissionProximity.distanceMiles)} c={`${score.power.transmissionProximity.points} pts`} />
            <Row a="Highest nearby voltage" b={`${score.power.voltage.voltageKv ?? "?"} kV`} c={`${score.power.voltage.points} pts`} />
            <Row a="Queue density (5 mi)" b={`${Math.round(score.queue.densityNearbyMw)} MW active`} c={`${score.queue.points} pts`} />
          </>
        )}
        <Text style={styles.muted}>Nearest substation: {context.nearestSubstationName ?? "unknown"}.</Text>

        <Text style={styles.h2}>Site Characteristics</Text>
        <Text style={styles.p}>
          {`Acres: ${site.acres ?? "?"} · Zoning: ${site.zoning ?? "unknown"} · Price: ${site.price ? `$${(site.price / 1e6).toFixed(1)}M` : "unlisted"}`}
        </Text>
        {satellite && (
          <Text style={styles.p}>
            {`Slope (mean): ${satellite.slopePctMean}% · Elevation: ${satellite.elevationMMean} m · Land cover: ${satellite.landCoverClass} · NDVI: ${satellite.ndviMean} · Flood proximity: ${satellite.floodProximityM} m`}
          </Text>
        )}
        {satellite?.imageryThumbnailUrl && (
          <PdfImage src={satellite.imageryThumbnailUrl} style={{ marginTop: 8, width: 240, height: 240 }} />
        )}

        <Text style={styles.h2}>Network Proximity</Text>
        <Text style={styles.p}>
          Nearest PJM peering metro: ~{context.nearestPeeringMiles ?? "?"} mi.
        </Text>

        <Text style={styles.h2}>Risks & Deductions</Text>
        {score?.risk.deductions.length ? (
          score.risk.deductions.map((d, i) => (
            <Text key={i} style={styles.p}>
              • {d.reason} (−{d.amount} pts)
            </Text>
          ))
        ) : (
          <Text style={styles.p}>No deductions recorded.</Text>
        )}

        <Text style={styles.h2}>Diligence Checklist</Text>
        <Text style={styles.p}>1. Utility capacity confirmation for nearest substation.</Text>
        <Text style={styles.p}>2. ISO interconnection queue study timeline + cost.</Text>
        <Text style={styles.p}>3. Fiber route confirmation with nearest carrier hotels.</Text>
        <Text style={styles.p}>4. Phase I environmental + wetland delineation.</Text>
        <Text style={styles.p}>5. Local zoning + special-use permit path.</Text>

        <Text style={styles.watermark}>
          PowerSite AI — Estimated Suitability. {tierDisclaimer}
        </Text>
      </Page>
    </Document>
  );
}

function Row({ a, b, c }: { a: string; b: string; c: string }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text style={styles.cell}>{a}</Text>
      <Text style={styles.cell}>{b}</Text>
      <Text style={styles.cell}>{c}</Text>
    </View>
  );
}

function fmtMi(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)} mi`;
}
