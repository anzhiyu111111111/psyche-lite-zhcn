import { describe, expect, it, vi, afterEach } from "vitest";
import "../src/instruments/init-lite";
import { GUIDED_LITE_ORDER, computeGuidedProgress } from "../src/instruments/guidedLite";
import { getInstrument } from "../src/instruments/registry";
import { tInst, tItem } from "../src/i18n";
import { resolveIntakeSubmitUrl, submitAssessmentToWorker, type SubmissionMetaState } from "../src/lib/submission";
import { usePsycheStore } from "../src/state/store";
import type { InstrumentResult, InstrumentSession } from "../src/instruments/types";

describe("Simplified Chinese Guided Lite-14 battery", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("contains exactly 14 instruments totaling 260 items and omits riasec-48", () => {
    expect(GUIDED_LITE_ORDER).toHaveLength(14);
    expect(GUIDED_LITE_ORDER).not.toContain("riasec-48");

    let sum = 0;
    for (const id of GUIDED_LITE_ORDER) {
      const reg = getInstrument(id);
      expect(reg, `Missing registered instrument ${id}`).toBeDefined();
      sum += reg!.instrument.itemCount;
      const zh = tInst(reg!.instrument, "zh");
      expect(zh.name).not.toContain("繁體");
      expect(zh.description).not.toContain("這");
      for (const item of reg!.instrument.items) {
        const textZh = tItem(item.text, "zh");
        expect(textZh).not.toContain("這");
        expect(textZh).not.toContain("為");
      }
    }
    expect(sum).toBe(260);
  });

  it("tracks guided progress and finds next incomplete module accurately", () => {
    const empty = computeGuidedProgress({}, {});
    expect(empty.totalModules).toBe(14);
    expect(empty.completedModules).toBe(0);
    expect(empty.totalItems).toBe(260);
    expect(empty.answeredItems).toBe(0);
    expect(empty.nextIncompleteId).toBe("ipip-neo-60");
    expect(empty.allCompleted).toBe(false);

    const sessions: Record<string, InstrumentSession> = {
      "ipip-neo-60": {
        instrumentId: "ipip-neo-60",
        startedAt: 1000,
        completedAt: 2000,
        responses: [],
      },
      "ecr-r": {
        instrumentId: "ecr-r",
        startedAt: 3000,
        responses: [{ itemId: "ecr-1", value: 4, timestamp: 3500 }],
      },
    };
    const results: Record<string, InstrumentResult> = {
      "ipip-neo-60": { instrumentId: "ipip-neo-60", completedAt: 2000, scores: [] },
    };

    const partial = computeGuidedProgress(sessions, results);
    expect(partial.completedModules).toBe(1);
    expect(partial.answeredItems).toBe(61);
    expect(partial.nextIncompleteId).toBe("ecr-r");
    expect(partial.allCompleted).toBe(false);
  });

  it("enforces explicit consent and posts compatible JSON payload on submit", async () => {
    const unconsented: SubmissionMetaState = {
      submissionId: "11111111-1111-4111-8111-111111111111",
      respondentLabel: "测试者",
      consentAccepted: false,
      consentAcceptedAt: null,
      submittedReceipt: null,
    };
    const blocked = await submitAssessmentToWorker(
      JSON.stringify({ sessions: {}, results: {}, selectedTier: "lite" }),
      unconsented,
    );
    expect(blocked.ok).toBe(false);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        submissionId: "11111111-1111-4111-8111-111111111111",
        receivedAt: "2026-12-17T09:10:00.000Z",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const consented: SubmissionMetaState = {
      ...unconsented,
      consentAccepted: true,
      consentAcceptedAt: "2026-12-17T09:00:00.000Z",
    };
    const okRes = await submitAssessmentToWorker(
      JSON.stringify({ sessions: { "crt-7": { responses: [] } }, results: { "crt-7": { scores: [] } }, selectedTier: "lite" }),
      consented,
    );
    expect(okRes).toEqual({
      ok: true,
      submissionId: "11111111-1111-4111-8111-111111111111",
      receivedAt: "2026-12-17T09:10:00.000Z",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    const posted = JSON.parse(init.body as string);
    expect(posted.submissionMeta.consentAccepted).toBe(true);
    expect(posted.submissionMeta.locale).toBe("zh-CN");
    expect(posted.selectedTier).toBe("lite");
  });

  it("uses same-origin /submit on workers.dev and jumps item index without looping", () => {
    expect(resolveIntakeSubmitUrl("survey-zh.aionios1121.workers.dev")).toBe("/submit");
    expect(resolveIntakeSubmitUrl("anzhiyu111111111.github.io")).toBe("https://psyche-intake.aionios1121.workers.dev/submit");

    usePsycheStore.getState().jumpToItem(15);
    expect(usePsycheStore.getState().currentItemIndex).toBe(15);
    usePsycheStore.getState().jumpToItem(-3);
    expect(usePsycheStore.getState().currentItemIndex).toBe(0);
  });
});
