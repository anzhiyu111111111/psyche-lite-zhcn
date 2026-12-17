/**
 * Facet alignment for the IPIP-NEO-120 vs IPIP-NEO-300 comparison tab.
 *
 * Both instruments score the same 30 NEO-PI-R facets and key them the same
 * way: the domain letter plus the facet's position inside that domain
 * (`N1` … `C6`). Their facet NAMES are not reliable join keys — a stored
 * IPIP-NEO-120 result reports `scaleName: "N1"` where IPIP-NEO-300 reports
 * `scaleName: "Anxiety"` — so alignment is by facet id only. Display names
 * come from `NEO_FACETS`; whatever name a result or profile row carries is
 * ignored, and a row whose id is not one of the 30 canonical ids is dropped.
 */

export type NeoDomain = "O" | "C" | "E" | "A" | "N";

export interface NeoFacet {
  id: string;
  name: string;
  domain: NeoDomain;
}

/** Same order as the dashboard's DOMAIN_ORDER. */
export const NEO_DOMAIN_ORDER: readonly NeoDomain[] = ["O", "C", "E", "A", "N"];

export const NEO_DOMAIN_LABELS: Record<NeoDomain, string> = {
  O: "Openness",
  C: "Conscientiousness",
  E: "Extraversion",
  A: "Agreeableness",
  N: "Neuroticism",
};

/** The 30 NEO-PI-R facets, grouped by domain in NEO_DOMAIN_ORDER. */
export const NEO_FACETS: readonly NeoFacet[] = [
  { id: "O1", name: "Imagination", domain: "O" },
  { id: "O2", name: "Artistic Interests", domain: "O" },
  { id: "O3", name: "Emotionality", domain: "O" },
  { id: "O4", name: "Adventurousness", domain: "O" },
  { id: "O5", name: "Intellect", domain: "O" },
  { id: "O6", name: "Liberalism", domain: "O" },
  { id: "C1", name: "Self-Efficacy", domain: "C" },
  { id: "C2", name: "Orderliness", domain: "C" },
  { id: "C3", name: "Dutifulness", domain: "C" },
  { id: "C4", name: "Achievement-Striving", domain: "C" },
  { id: "C5", name: "Self-Discipline", domain: "C" },
  { id: "C6", name: "Cautiousness", domain: "C" },
  { id: "E1", name: "Friendliness", domain: "E" },
  { id: "E2", name: "Gregariousness", domain: "E" },
  { id: "E3", name: "Assertiveness", domain: "E" },
  { id: "E4", name: "Activity Level", domain: "E" },
  { id: "E5", name: "Excitement-Seeking", domain: "E" },
  { id: "E6", name: "Cheerfulness", domain: "E" },
  { id: "A1", name: "Trust", domain: "A" },
  { id: "A2", name: "Morality", domain: "A" },
  { id: "A3", name: "Altruism", domain: "A" },
  { id: "A4", name: "Cooperation", domain: "A" },
  { id: "A5", name: "Modesty", domain: "A" },
  { id: "A6", name: "Sympathy", domain: "A" },
  { id: "N1", name: "Anxiety", domain: "N" },
  { id: "N2", name: "Anger", domain: "N" },
  { id: "N3", name: "Depression", domain: "N" },
  { id: "N4", name: "Self-Consciousness", domain: "N" },
  { id: "N5", name: "Immoderation", domain: "N" },
  { id: "N6", name: "Vulnerability", domain: "N" },
];

/** Facet id → 0–100 score for one instrument. */
export type FacetScoreMap = Readonly<Record<string, number>>;

export interface AlignedFacetRow {
  id: string;
  name: string;
  domain: NeoDomain;
  neo120: number | null;
  neo300: number | null;
}

export interface AlignedDomainGroup {
  domain: NeoDomain;
  label: string;
  rows: AlignedFacetRow[];
}

const CANONICAL_IDS = new Set(NEO_FACETS.map((f) => f.id));

function finiteOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function recordOrNull(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * One row per canonical facet, in NEO_FACETS order. A facet an instrument did
 * not score is `null` on that side, never a borrowed neighbour's value.
 */
export function alignNeoFacets(neo120: FacetScoreMap, neo300: FacetScoreMap): AlignedFacetRow[] {
  return NEO_FACETS.map((f) => ({
    id: f.id,
    name: f.name,
    domain: f.domain,
    neo120: Object.hasOwn(neo120, f.id) ? finiteOrNull(neo120[f.id]) : null,
    neo300: Object.hasOwn(neo300, f.id) ? finiteOrNull(neo300[f.id]) : null,
  }));
}

/**
 * Per-instrument maps from a profile's `big_five.facet_scores` rows (the
 * synthesis `FacetScore` shape: `facet_id`, `name`, `neo120`, `neo300`, …).
 * Keys on `facet_id`; `name` is ignored. Non-canonical ids and non-finite
 * scores are skipped; on a duplicated id the first finite score wins.
 */
export function facetMapsFromProfile(facetScores: unknown): { neo120: FacetScoreMap; neo300: FacetScoreMap } {
  const neo120: Record<string, number> = {};
  const neo300: Record<string, number> = {};
  if (!Array.isArray(facetScores)) return { neo120, neo300 };
  for (const raw of facetScores) {
    const row = recordOrNull(raw);
    const id = row?.facet_id;
    if (!row || typeof id !== "string" || !CANONICAL_IDS.has(id)) continue;
    const v120 = finiteOrNull(row.neo120);
    const v300 = finiteOrNull(row.neo300);
    if (v120 !== null && !Object.hasOwn(neo120, id)) neo120[id] = v120;
    if (v300 !== null && !Object.hasOwn(neo300, id)) neo300[id] = v300;
  }
  return { neo120, neo300 };
}

/**
 * Map from one instrument's scored result (`InstrumentResult.scores`:
 * `scaleId`, `scaleName`, `normalized`). Keys on `scaleId`; `scaleName` is
 * ignored. Domain-level scales (`N`, `E`, …) are not facet ids and drop out.
 */
export function facetMapFromScaleScores(scores: unknown): FacetScoreMap {
  const out: Record<string, number> = {};
  if (!Array.isArray(scores)) return out;
  for (const raw of scores) {
    const s = recordOrNull(raw);
    const id = s?.scaleId;
    if (!s || typeof id !== "string" || !CANONICAL_IDS.has(id)) continue;
    const v = finiteOrNull(s.normalized);
    if (v !== null && !Object.hasOwn(out, id)) out[id] = v;
  }
  return out;
}

export function groupByDomain(rows: readonly AlignedFacetRow[]): AlignedDomainGroup[] {
  return NEO_DOMAIN_ORDER.map((domain) => ({
    domain,
    label: NEO_DOMAIN_LABELS[domain],
    rows: rows.filter((r) => r.domain === domain),
  }));
}

export interface NeoCoverage {
  neo120: number;
  neo300: number;
  both: number;
}

/** How many of the 30 facets each instrument scored, and how many both did. */
export function neoCoverage(rows: readonly AlignedFacetRow[]): NeoCoverage {
  let neo120 = 0;
  let neo300 = 0;
  let both = 0;
  for (const r of rows) {
    if (r.neo120 !== null) neo120++;
    if (r.neo300 !== null) neo300++;
    if (r.neo120 !== null && r.neo300 !== null) both++;
  }
  return { neo120, neo300, both };
}
