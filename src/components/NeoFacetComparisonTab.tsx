import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  alignNeoFacets,
  facetMapsFromProfile,
  groupByDomain,
  neoCoverage,
  NEO_FACETS,
} from "./neoFacetAlignment";
import { tScale, useLang } from "../i18n";

const INSTRUMENTS = [
  { key: "neo120", label: "IPIP-NEO-120", detailEn: "4 items per facet", detailZh: "每構面 4 題", color: "#d97706" },
  { key: "neo300", label: "IPIP-NEO-300", detailEn: "10 items per facet", detailZh: "每構面 10 題", color: "#2563eb" },
] as const;

/** Row height per facet; two 10px bars plus spacing. */
const ROW_HEIGHT = 34;
const AXIS_HEIGHT = 30;

// Grouped horizontal bars, one small chart per domain: at phone width a
// 30-spoke radar has no room for its facet labels, while a horizontal bar
// keeps each label on its own line and reads the gap as a length difference.
export function NeoFacetComparisonTab({ facetScores }: { facetScores: unknown }) {
  const [lang] = useLang();
  const { neo120, neo300 } = facetMapsFromProfile(facetScores);
  const rows = alignNeoFacets(neo120, neo300);
  const coverage = neoCoverage(rows);
  const missing = INSTRUMENTS.filter((i) => coverage[i.key] === 0).map((i) => i.label);
  const oneSided = NEO_FACETS.length - coverage.both;

  return (
    <>
      <h2 style={{ fontSize: "1.25rem", marginBottom: "0.5rem" }}>
        {lang === "en"
          ? "Big Five Facets: IPIP-NEO-120 vs IPIP-NEO-300"
          : "大五人格細分構面比對：IPIP-NEO-120 vs IPIP-NEO-300"}
      </h2>
      {missing.length > 0 ? (
        <div
          role="status"
          style={{
            padding: "1.25rem",
            border: "1px dashed #d1d5db",
            borderRadius: "0.5rem",
            background: "#f9fafb",
            color: "#4b5563",
            fontSize: "0.875rem",
          }}
        >
          {lang === "en" ? (
            <>
              <strong>No facet comparison for this profile.</strong> It has no facet scores from {missing.join(" or ")}.
              The comparison needs facet scores from both IPIP-NEO-120 and IPIP-NEO-300, which the Heavy tier collects.
            </>
          ) : (
            <>
              <strong>此心理檔案目前無構面比對資料。</strong> 缺少 {missing.join(" 或 ")} 的細分構面分數。
              本圖表需同時具備 IPIP-NEO-120 與 IPIP-NEO-300 的構面分數（完整版方案會涵蓋此兩份量表）。
            </>
          )}
        </div>
      ) : (
        <>
          <p style={{ color: "#6b7280", fontSize: "0.875rem", marginBottom: "0.75rem" }}>
            {lang === "en"
              ? "The two instruments score the same 30 facets; each facet shows both scores side by side, grouped by domain."
              : "兩份量表均針對相同的 30 個細分構面計分；各構面依主維度分組並並列顯示分數。"}
          </p>
          <p data-testid="neo-gap-note" style={{ color: "#6b7280", fontSize: "0.8rem", marginBottom: "1rem" }}>
            {lang === "en"
              ? "A gap between a facet's two bars is measurement disagreement: the instruments use different items (4 vs 10 per facet) and were answered in separate sittings."
              : "同一構面兩條長條圖之間的落差代表測量差異：兩量表採用不同題項數（每構面 4 題 vs 10 題）且於不同時段作答。"}
          </p>

          <div
            aria-label="Legend"
            style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1.25rem", fontSize: "0.8rem", marginBottom: "1.25rem" }}
          >
            {INSTRUMENTS.map((i) => (
              <span key={i.key} style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                <span style={{ width: 12, height: 12, borderRadius: 2, background: i.color, flexShrink: 0 }} />
                <strong style={{ color: "#374151" }}>{i.label}</strong>
                <span style={{ color: "#9ca3af" }}>({lang === "en" ? i.detailEn : i.detailZh})</span>
              </span>
            ))}
          </div>

          {groupByDomain(rows).map((group) => {
            const domainTitle = tScale(group.label, lang);
            return (
              <section key={group.domain} aria-label={`${domainTitle} facets`} style={{ marginBottom: "1.5rem" }}>
                <h3 style={{ fontSize: "1rem", marginBottom: "0.25rem" }}>{domainTitle}</h3>
                <ResponsiveContainer width="100%" height={group.rows.length * ROW_HEIGHT + AXIS_HEIGHT}>
                  <BarChart
                    data={group.rows.map((r) => ({
                      name: tScale(r.name, lang),
                      neo120: r.neo120 === null ? null : Math.round(r.neo120),
                      neo300: r.neo300 === null ? null : Math.round(r.neo300),
                    }))}
                    layout="vertical"
                    barGap={1}
                    margin={{ top: 4, right: 12, bottom: 0, left: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} fontSize={11} />
                    <YAxis type="category" dataKey="name" width={145} fontSize={11} interval={0} />
                    <Tooltip formatter={(value) => (value === null || value === undefined ? "—" : value)} />
                    {INSTRUMENTS.map((i) => (
                      <Bar
                        key={i.key}
                        dataKey={i.key}
                        name={i.label}
                        fill={i.color}
                        radius={[0, 3, 3, 0]}
                        barSize={10}
                        isAnimationActive={false}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </section>
            );
          })}

          {oneSided > 0 && (
            <p style={{ color: "#9ca3af", fontSize: "0.75rem" }}>
              {lang === "en"
                ? `${oneSided} of ${NEO_FACETS.length} facets have a score from only one instrument; the other bar is absent, not zero.`
                : `共 ${NEO_FACETS.length} 個構面中有 ${oneSided} 個僅有單一量表分數；未顯示長條表示缺值而非零分。`}
            </p>
          )}
        </>
      )}
    </>
  );
}
