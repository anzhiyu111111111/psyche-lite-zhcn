import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { InstrumentResult } from "../instruments/types";
import { getInstrument } from "../instruments/registry";
import { tInst, tScale, tScoreTier, useLang } from "../i18n";

interface ResultsViewerProps {
  result: InstrumentResult;
}

export function ResultsViewer({ result }: ResultsViewerProps) {
  const [lang] = useLang();
  const registered = getInstrument(result.instrumentId);
  if (!registered) {
    return (
      <p>
        {lang === "en" ? `Unknown instrument: ${result.instrumentId}` : `未知量表：${result.instrumentId}`}
      </p>
    );
  }

  const { instrument } = registered;
  const instName = tInst(instrument, lang).name;

  // Separate domain and facet scores
  const domainScores = result.scores.filter(
    (s) => instrument.scales.find((sc) => sc.id === s.scaleId && !sc.parentId)
  );
  const facetScores = result.scores.filter(
    (s) => instrument.scales.find((sc) => sc.id === s.scaleId && sc.parentId)
  );

  // Group facets by domain
  const facetsByDomain = new Map<string, typeof facetScores>();
  for (const fs of facetScores) {
    const scale = instrument.scales.find((s) => s.id === fs.scaleId);
    if (!scale?.parentId) continue;
    const existing = facetsByDomain.get(scale.parentId) ?? [];
    existing.push(fs);
    facetsByDomain.set(scale.parentId, existing);
  }

  const radarData = domainScores.map((s) => ({
    trait: tScale(s.scaleName, lang),
    score: Math.round(s.normalized),
    fullMark: 100,
  }));

  return (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <h3>{lang === "en" ? `${instName} Results` : `${instName} — 测验结果`}</h3>
      <p style={{ color: "#6b7280", fontSize: "0.875rem" }}>
        {lang === "en"
          ? `Completed ${new Date(result.completedAt).toLocaleDateString()}`
          : `完成日期：${new Date(result.completedAt).toLocaleDateString()}`}
      </p>

      {/* Radar chart for domain scores */}
      {domainScores.length >= 3 && (
        <div style={{ marginBottom: "2rem" }}>
          <h4>{lang === "en" ? "Domain Overview" : "维度总览"}</h4>
          <ResponsiveContainer width="100%" height={350}>
            <RadarChart data={radarData}>
              <PolarGrid />
              <PolarAngleAxis dataKey="trait" />
              <PolarRadiusAxis domain={[0, 100]} />
              <Radar
                dataKey="score"
                stroke="#2563eb"
                fill="#2563eb"
                fillOpacity={0.3}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Domain score cards */}
      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        {domainScores.map((ds) => (
          <div
            key={ds.scaleId}
            style={{
              padding: "1rem",
              border: "1px solid #e5e7eb",
              borderRadius: "0.5rem",
            }}
          >
            <div style={{ fontWeight: 600 }}>
              {tScale(ds.scaleName, lang)}
              {ds.source === "fixed-form" && (
                <span style={{ fontSize: "0.65rem", fontWeight: 400, color: "#9ca3af", marginLeft: "0.4rem" }}>
                  {lang === "en" ? "(fixed-form)" : "(固定题本)"}
                </span>
              )}
            </div>
            <div style={{ fontSize: "2rem", fontWeight: 700, color: "#2563eb" }}>
              {Math.round(ds.normalized)}
            </div>
            <div style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
              {lang === "en"
                ? `out of 100 (${tScoreTier(ds.normalized, lang)})`
                : `满分 100（${tScoreTier(ds.normalized, lang)}）`}
            </div>
          </div>
        ))}
      </div>

      {/* Facet breakdown per domain */}
      {domainScores.map((ds) => {
        const facets = facetsByDomain.get(ds.scaleId);
        if (!facets || facets.length === 0) return null;

        const barData = facets.map((f) => {
          const fName = tScale(f.scaleName, lang);
          return {
            name: f.source === "fixed-form" ? `${fName} ${lang === "en" ? "(fixed-form)" : "(固定题本)"}` : fName,
            score: Math.round(f.normalized),
          };
        });

        const domainName = tScale(ds.scaleName, lang);
        return (
          <div key={ds.scaleId} style={{ marginTop: "2rem" }}>
            <h4>{lang === "en" ? `${domainName} Facets` : `${domainName} — 细分构面`}</h4>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={barData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" domain={[0, 100]} />
                <YAxis type="category" dataKey="name" width={150} fontSize={12} />
                <Tooltip />
                <Bar dataKey="score" fill="#2563eb" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );
      })}
    </div>
  );
}
