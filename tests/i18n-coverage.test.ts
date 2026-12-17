import { describe, expect, it } from "vitest";
import "../src/instruments/init";
import { getAllInstruments } from "../src/instruments/registry";
import { INSTRUMENT_CATEGORIES } from "../src/instruments/tiers";
import type { Tier } from "../src/instruments/types";
import {
  CAT_ZH,
  INSTRUMENT_ZH,
  ITEM_TRANSLATIONS,
  LABEL_ZH,
  SCALE_ZH,
  TIER_ZH,
  countCjkAwareWords,
  tInst,
  tItem,
  tItemEnSub,
  tLabel,
  tScale,
} from "../src/i18n";

const CJK_RE = /[\u4e00-\u9fff]/;

describe("Simplified Chinese (zh-CN) localization coverage", () => {
  const registered = getAllInstruments();

  it("covers all registered instruments' metadata", () => {
    expect(registered.length).toBeGreaterThanOrEqual(31);
    const missingIds: string[] = [];

    for (const { instrument } of registered) {
      const zh = INSTRUMENT_ZH[instrument.id];
      if (!zh || !zh.name.trim() || !zh.shortName.trim() || !zh.description.trim()) {
        missingIds.push(instrument.id);
      }
      expect(tInst(instrument, "en").name).toBe(instrument.name);
      expect(tInst(instrument, "zh").name).toBeTruthy();
      expect(tInst(instrument, "bilingual").name).toContain(instrument.name);
    }

    expect(missingIds).toEqual([]);
  });

  it("covers 100% of registered scales, item texts, and response labels", () => {
    const missingScales: string[] = [];
    const missingItems: string[] = [];
    const missingLabels: string[] = [];

    for (const { instrument } of registered) {
      for (const scale of instrument.scales) {
        const zh = SCALE_ZH[scale.name];
        if (!zh || !CJK_RE.test(zh)) {
          missingScales.push(`${instrument.id}:${scale.name}`);
        }
        expect(tScale(scale.name, "en")).toBe(scale.name);
      }

      for (const item of instrument.items) {
        const zh = ITEM_TRANSLATIONS[item.text];
        if (!zh || !zh.trim() || !CJK_RE.test(zh)) {
          missingItems.push(`${instrument.id}:${item.id}`);
        }
        expect(tItem(item.text, "en")).toBe(item.text);
        expect(tItem(item.text, "zh")).toBe(zh);
        expect(tItemEnSub(item.text, "bilingual")).toBe(item.text);
        expect(tItemEnSub(item.text, "zh")).toBeNull();

        if ("labels" in item.response && Array.isArray(item.response.labels)) {
          for (const label of item.response.labels) {
            const zhLabel = LABEL_ZH[label];
            if (!zhLabel || !CJK_RE.test(zhLabel)) {
              missingLabels.push(`${instrument.id}:${label}`);
            }
            expect(tLabel(label, "en")).toBe(label);
            expect(tLabel(label, "zh")).toBe(zhLabel);
          }
        }
        if ("options" in item.response && Array.isArray(item.response.options)) {
          for (const opt of item.response.options) {
            const zhOpt = LABEL_ZH[opt];
            if (!zhOpt || !CJK_RE.test(zhOpt)) {
              missingLabels.push(`${instrument.id}:${opt}`);
            }
          }
        }
      }
    }

    expect(missingScales).toEqual([]);
    expect(missingItems).toEqual([]);
    expect(missingLabels).toEqual([]);
  });

  it("covers all categories and tiers", () => {
    for (const cat of INSTRUMENT_CATEGORIES) {
      const zh = CAT_ZH[cat.name];
      expect(zh).toBeTruthy();
      expect(CJK_RE.test(zh!)).toBe(true);
    }

    const tiers: Tier[] = ["lite", "standard", "heavy"];
    for (const tier of tiers) {
      expect(TIER_ZH[tier].label).toBeTruthy();
      expect(TIER_ZH[tier].estimatedItems).toBeTruthy();
      expect(TIER_ZH[tier].estimatedTime).toBeTruthy();
    }
  });

  it("preserves CRT-7 letter options (a/b/c) in translated prompt", () => {
    const crt = registered.find((r) => r.instrument.id === "crt-7")?.instrument;
    expect(crt).toBeDefined();
    const stockItem = crt!.items.find((i) => i.response.type === "text");
    expect(stockItem).toBeDefined();
    const zh = tItem(stockItem!.text, "zh");
    expect(zh).toContain("(a)");
    expect(zh).toContain("(b)");
    expect(zh).toContain("(c)");
    expect(zh).toContain("a");
    expect(zh).toContain("b");
    expect(zh).toContain("c");
  });

  it("counts CJK characters and English tokens accurately for open-ended responses", () => {
    expect(countCjkAwareWords("")).toBe(0);
    expect(countCjkAwareWords("這是一段測試文字 test 123")).toBe(10);
  });
});
