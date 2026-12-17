import { getInstrument } from "./registry";
import type { InstrumentResult, InstrumentSession } from "./types";

/**
 * Curated 14-instrument Guided Lite order (260 items total, omitting riasec-48
 * to maximize relational/cognitive/personality signal density while avoiding survey fatigue).
 */
export const GUIDED_LITE_ORDER: string[] = [
  "ipip-neo-60",
  "ecr-r",
  "iri-28",
  "sd3",
  "self-monitoring-18",
  "ncs-18",
  "phq8-gad7",
  "rosenberg",
  "erq-10",
  "bpns-9",
  "grit-s",
  "crt-7",
  "loc-ie4",
  "open-ended",
];

export interface GuidedProgressSummary {
  totalModules: number;
  completedModules: number;
  totalItems: number;
  answeredItems: number;
  nextIncompleteId: string | null;
  allCompleted: boolean;
}

export function computeGuidedProgress(
  sessions: Record<string, InstrumentSession>,
  results: Record<string, InstrumentResult>,
): GuidedProgressSummary {
  let completedModules = 0;
  let totalItems = 0;
  let answeredItems = 0;
  let nextIncompleteId: string | null = null;

  for (const id of GUIDED_LITE_ORDER) {
    const reg = getInstrument(id);
    const itemCount = reg?.instrument.itemCount ?? 0;
    totalItems += itemCount;

    const isDone = Boolean(results[id]);
    if (isDone) {
      completedModules += 1;
      answeredItems += itemCount;
    } else {
      const answered = sessions[id]?.responses.length ?? 0;
      answeredItems += Math.min(answered, itemCount);
      if (nextIncompleteId === null) {
        nextIncompleteId = id;
      }
    }
  }

  return {
    totalModules: GUIDED_LITE_ORDER.length,
    completedModules,
    totalItems,
    answeredItems,
    nextIncompleteId,
    allCompleted: completedModules === GUIDED_LITE_ORDER.length && GUIDED_LITE_ORDER.length > 0,
  };
}
