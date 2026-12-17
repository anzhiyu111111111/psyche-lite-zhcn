import { useCallback, useEffect, useRef, useState } from "react";
import { usePsycheStore } from "../state/store";
import { getInstrument } from "../instruments/registry";
import type { InstrumentResult } from "../instruments/types";
import { LikertScale } from "./LikertScale";
import { ProgressBar } from "./ProgressBar";
import {
  countCjkAwareWords,
  tInst,
  tItem,
  tItemEnSub,
  tLabel,
  useLang,
} from "../i18n";
import { LangSwitcher } from "../i18n/LangSwitcher";

export interface GuidedRunnerMeta {
  moduleIndex: number;
  moduleCount: number;
  overallAnswered: number;
  overallTotal: number;
  isLastModule: boolean;
  nextModuleName?: string;
  onScoredAdvance: (result: InstrumentResult) => void;
  onShowOverview: () => void;
}

interface TestRunnerProps {
  guidedMeta?: GuidedRunnerMeta;
}

export function TestRunner({ guidedMeta }: TestRunnerProps) {
  const [lang] = useLang();
  const activeId = usePsycheStore((s) => s.activeInstrumentId);
  const currentIndex = usePsycheStore((s) => s.currentItemIndex);
  const sessions = usePsycheStore((s) => s.sessions);
  const recordResponse = usePsycheStore((s) => s.recordResponse);
  const advanceItem = usePsycheStore((s) => s.advanceItem);
  const goBackItem = usePsycheStore((s) => s.goBackItem);
  const completeInstrument = usePsycheStore((s) => s.completeInstrument);
  const setActiveInstrument = usePsycheStore((s) => s.setActiveInstrument);

  const registered = activeId ? getInstrument(activeId) : undefined;
  const instrument = registered?.instrument;
  const scoreFn = registered?.score;
  const session = activeId ? sessions[activeId] : undefined;

  const totalItems = instrument?.itemCount ?? 0;
  const currentItem = instrument?.items[currentIndex];
  const answeredCount = session?.responses.length ?? 0;

  const existingResponse = currentItem
    ? session?.responses.find((r) => r.itemId === currentItem.id)
    : undefined;

  const [textValue, setTextValue] = useState("");
  const [numericValue, setNumericValue] = useState("");
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumedInstRef = useRef<string | null>(null);

  // Resume automatically at the first unanswered item when re-entering an in-progress module
  useEffect(() => {
    if (!instrument || !activeId || !session) return;
    if (resumedInstRef.current === activeId) return;
    resumedInstRef.current = activeId;
    if (currentIndex === 0 && session.responses.length > 0) {
      const answeredIds = new Set(session.responses.map((r) => r.itemId));
      const firstUnanswered = instrument.items.findIndex((it) => !answeredIds.has(it.id));
      const targetIdx = firstUnanswered === -1 ? instrument.itemCount : firstUnanswered;
      for (let i = 0; i < targetIdx; i++) {
        advanceItem();
      }
    }
  }, [activeId, instrument, session, currentIndex, advanceItem]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (existingResponse) {
      if (typeof existingResponse.value === "string") {
        setTextValue(existingResponse.value);
        setNumericValue("");
      } else if (typeof existingResponse.value === "number") {
        setNumericValue(String(existingResponse.value));
        setTextValue("");
      }
    } else {
      setTextValue("");
      setNumericValue("");
    }
  }, [existingResponse, currentIndex]);

  const scheduleAdvance = useCallback(() => {
    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = setTimeout(() => {
      if (currentIndex < totalItems) {
        advanceItem();
      }
    }, 180);
  }, [currentIndex, totalItems, advanceItem]);

  const handleLikertResponse = useCallback(
    (value: number) => {
      if (!currentItem) return;
      recordResponse({
        itemId: currentItem.id,
        value,
        timestamp: Date.now(),
      });
      scheduleAdvance();
    },
    [currentItem, recordResponse, scheduleAdvance]
  );

  const handleBinaryResponse = useCallback(
    (value: number) => {
      if (!currentItem) return;
      recordResponse({
        itemId: currentItem.id,
        value,
        timestamp: Date.now(),
      });
      scheduleAdvance();
    },
    [currentItem, recordResponse, scheduleAdvance]
  );

  // Keyboard shortcuts for Likert (min..max digits)
  useEffect(() => {
    if (!currentItem || currentItem.response.type !== "likert") return;
    const { min, max } = currentItem.response;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      if (/^[0-9]$/.test(e.key)) {
        const val = Number(e.key);
        if (val >= min && val <= max) {
          e.preventDefault();
          handleLikertResponse(val);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentItem, handleLikertResponse]);

  // Binary keyboard handler (T/F or 1/2)
  useEffect(() => {
    if (!currentItem || currentItem.response.type !== "binary") return;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      const key = e.key.toLowerCase();
      if (key === "t" || key === "1") {
        e.preventDefault();
        handleBinaryResponse(1);
      } else if (key === "f" || key === "2") {
        e.preventDefault();
        handleBinaryResponse(0);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentItem, handleBinaryResponse]);

  const handleTextSubmit = useCallback(() => {
    if (!currentItem) return;
    const value = currentItem.response.type === "numeric" ? numericValue : textValue;
    if (!value.trim()) return;

    recordResponse({
      itemId: currentItem.id,
      value: currentItem.response.type === "numeric" ? Number(value) : value,
      timestamp: Date.now(),
    });

    if (currentIndex < totalItems) {
      advanceItem();
    }
  }, [currentItem, textValue, numericValue, currentIndex, totalItems, recordResponse, advanceItem]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      if (e.key === "ArrowLeft" || e.key === "Backspace") {
        e.preventDefault();
        goBackItem();
      }
      if (e.key === "ArrowRight" && existingResponse && currentIndex < totalItems) {
        e.preventDefault();
        advanceItem();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [goBackItem, advanceItem, currentIndex, totalItems, existingResponse]);

  if (!instrument || !activeId || !session) {
    return null;
  }

  const handleFinishModule = () => {
    if (!scoreFn) return;
    const result = scoreFn(instrument, session);
    completeInstrument(result);
    if (guidedMeta) {
      guidedMeta.onScoredAdvance(result);
    }
  };

  // Module completed
  if (currentIndex >= totalItems) {
    const allAnswered = answeredCount >= totalItems;
    const instText = tInst(instrument, lang);

    return (
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "1.5rem 1rem", textAlign: "center" }}>
        {guidedMeta && (
          <div style={{ marginBottom: "1rem", textAlign: "left" }}>
            <ProgressBar
              current={guidedMeta.overallAnswered}
              total={guidedMeta.overallTotal}
              label={`总体进度：已完成 ${guidedMeta.moduleIndex + 1} / ${guidedMeta.moduleCount} 个模块`}
            />
          </div>
        )}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "0.875rem",
            padding: "2rem 1.5rem",
          }}
        >
          <h2 style={{ marginTop: 0 }}>{instText.name}</h2>
          <ProgressBar current={answeredCount} total={totalItems} />
          {allAnswered ? (
            <>
              <p style={{ color: "#334155", margin: "1rem 0 1.5rem" }}>
                {lang === "en"
                  ? `All ${totalItems} items completed!`
                  : `本模块全部 ${totalItems} 题已完成作答！`}
              </p>
              <button
                onClick={handleFinishModule}
                style={{
                  padding: "0.85rem 2rem",
                  background: "#2563eb",
                  color: "#fff",
                  border: "none",
                  borderRadius: "0.625rem",
                  fontSize: "1rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  width: "100%",
                  maxWidth: "340px",
                }}
              >
                {guidedMeta
                  ? guidedMeta.isLastModule
                    ? "完成全部测评并提交结果"
                    : `确认进入下一部分${guidedMeta.nextModuleName ? `：${guidedMeta.nextModuleName}` : ""}`
                  : lang === "en"
                    ? "Calculate Scores"
                    : "计算量表分数"}
              </button>
            </>
          ) : (
            <p style={{ color: "#b45309" }}>
              {lang === "en"
                ? `${answeredCount} of ${totalItems} answered. Go back to complete remaining items.`
                : `本模块已作答 ${answeredCount} / ${totalItems} 题，请返回补齐剩余题目。`}
            </p>
          )}
          <div style={{ marginTop: "1rem", display: "flex", justifyContent: "center", gap: "1rem", flexWrap: "wrap" }}>
            <button
              onClick={() => goBackItem()}
              style={{
                padding: "0.5rem 1rem",
                background: "transparent",
                border: "1px solid #cbd5e1",
                borderRadius: "0.5rem",
                cursor: "pointer",
                fontSize: "0.875rem",
              }}
            >
              检查上一题
            </button>
            <button
              onClick={() => (guidedMeta ? guidedMeta.onShowOverview() : setActiveInstrument(null))}
              style={{
                padding: "0.5rem 1rem",
                background: "transparent",
                border: "1px solid #cbd5e1",
                borderRadius: "0.5rem",
                cursor: "pointer",
                fontSize: "0.875rem",
              }}
            >
              {guidedMeta ? "查看所有模块进度" : "返回首页"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentItem) return null;

  const instText = tInst(instrument, lang);
  const displayItemText = tItem(currentItem.text, lang);
  const subItemText = tItemEnSub(currentItem.text, lang);

  const instructionText =
    lang === "en"
      ? (currentItem.response.type === "likert"
          ? "How accurately does this describe you?"
          : currentItem.response.type === "binary"
            ? "Is this true or false for you?"
            : currentItem.response.type === "numeric"
              ? "Enter your answer:"
              : "Write your response:")
      : currentItem.response.type === "likert"
        ? "这项描述有多符合您的真实情况？"
        : currentItem.response.type === "binary"
          ? "这项描述对您来说是否正确？"
          : currentItem.response.type === "numeric"
            ? "请输入您的数字答案："
            : "请自由写出您的真实想法：";

  const hintText =
    lang === "en"
      ? (currentItem.response.type === "likert"
          ? `Press 1-${currentItem.response.max} or tap an option`
          : currentItem.response.type === "binary"
            ? "Press T/1 for True, F/2 for False"
            : currentItem.response.type === "numeric"
              ? "Type a number and press Enter"
              : "Write freely, then click Next")
      : currentItem.response.type === "likert"
        ? `点击下方按钮或按数字键 ${currentItem.response.min}–${currentItem.response.max} 自动跳下一题`
        : currentItem.response.type === "binary"
          ? "点击选项（或按 T/1 选是、F/2 选否）"
          : currentItem.response.type === "numeric"
            ? "输入数字后点击“下一题”或按 Enter"
            : "填写完成后点击“下一题”";

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "1rem 1rem 2rem" }}>
      {guidedMeta && (
        <div
          style={{
            marginBottom: "0.75rem",
            padding: "0.65rem 0.85rem",
            borderRadius: "0.625rem",
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            fontSize: "0.78rem",
            color: "#1e3a8a",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>模块 {guidedMeta.moduleIndex + 1} / {guidedMeta.moduleCount}</strong> · 总体已完成 {guidedMeta.overallAnswered} / {guidedMeta.overallTotal} 题
          </span>
          <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
            {Math.round((guidedMeta.overallAnswered / Math.max(1, guidedMeta.overallTotal)) * 100)}%
          </span>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>{instText.shortName}</h2>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <LangSwitcher />
          <button
            onClick={() => (guidedMeta ? guidedMeta.onShowOverview() : setActiveInstrument(null))}
            style={{
              padding: "0.35rem 0.7rem",
              background: "#fff",
              border: "1px solid #cbd5e1",
              borderRadius: "0.375rem",
              cursor: "pointer",
              fontSize: "0.75rem",
            }}
          >
            {guidedMeta ? "模块总览" : lang === "en" ? "Save & Exit" : "保存并离开"}
          </button>
        </div>
      </div>

      <ProgressBar
        current={answeredCount}
        total={totalItems}
        label={
          lang === "en"
            ? `Question ${currentIndex + 1} of ${totalItems}`
            : `本模块第 ${currentIndex + 1} / ${totalItems} 题`
        }
      />

      <div
        style={{
          textAlign: "center",
          padding: "1.5rem 1rem",
          marginBottom: "1rem",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "0.875rem",
        }}
      >
        <p style={{ fontSize: "0.875rem", color: "#64748b", marginTop: 0, marginBottom: "0.5rem" }}>
          {instructionText}
        </p>
        <p
          style={{
            fontSize: "1.3rem",
            fontWeight: 600,
            lineHeight: 1.5,
            color: "#0f172a",
            margin: subItemText ? "0.75rem 0 0.5rem" : "0.75rem 0 1.75rem",
          }}
        >
          {displayItemText}
        </p>
        {subItemText && (
          <p style={{ fontSize: "0.9rem", color: "#64748b", margin: "0 0 1.5rem" }}>
            {subItemText}
          </p>
        )}

        {currentItem.response.type === "likert" && (
          <LikertScale
            min={currentItem.response.min}
            max={currentItem.response.max}
            labels={currentItem.response.labels.map((l) => tLabel(l, lang))}
            value={typeof existingResponse?.value === "number" ? existingResponse.value : null}
            onChange={handleLikertResponse}
          />
        )}

        {currentItem.response.type === "binary" && (
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            {currentItem.response.labels.map((label, idx) => {
              const btnValue = idx === 0 ? 1 : 0;
              const isSelected = existingResponse?.value === btnValue;
              const displayLabel = tLabel(label, lang);
              return (
                <button
                  key={`${idx}-${label}`}
                  onClick={() => handleBinaryResponse(btnValue)}
                  style={{
                    padding: "0.9rem 2rem",
                    border: isSelected ? "2px solid #2563eb" : "1.5px solid #cbd5e1",
                    borderRadius: "0.625rem",
                    background: isSelected ? "#2563eb" : "#fff",
                    color: isSelected ? "#fff" : "#1e293b",
                    cursor: "pointer",
                    fontSize: "1.05rem",
                    fontWeight: isSelected ? 600 : 400,
                    minWidth: "130px",
                    transition: "all 0.15s",
                  }}
                >
                  <div>{displayLabel}</div>
                </button>
              );
            })}
          </div>
        )}

        {currentItem.response.type === "numeric" && (
          <div>
            <input
              type="number"
              step="any"
              value={numericValue}
              onChange={(e) => setNumericValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleTextSubmit();
              }}
              autoFocus
              style={{
                fontSize: "1.4rem",
                padding: "0.55rem 1rem",
                border: "2px solid #cbd5e1",
                borderRadius: "0.5rem",
                textAlign: "center",
                width: "200px",
              }}
            />
            <br />
            <button onClick={handleTextSubmit} style={{ ...btnNext, marginTop: "1rem" }}>
              {lang === "en" ? "Next" : "下一题"}
            </button>
          </div>
        )}

        {currentItem.response.type === "text" && (
          <div style={{ textAlign: "left" }}>
            <textarea
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              rows={6}
              placeholder="请用自己的话直接回答即可（按真实想法写，没有对错）..."
              autoFocus
              style={{
                width: "100%",
                boxSizing: "border-box",
                fontSize: "1rem",
                padding: "0.75rem",
                border: "1.5px solid #cbd5e1",
                borderRadius: "0.5rem",
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: "0.5rem",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.75rem", color: "#64748b" }}>
                {lang === "en"
                  ? `${textValue.trim().split(/\s+/).filter(Boolean).length} words`
                  : `已写 ${countCjkAwareWords(textValue)} 字${
                      currentItem.response.type === "text" && currentItem.response.minWords
                        ? `（建议 ${currentItem.response.minWords} 字左右，简短真实亦可）`
                        : ""
                    }`}
              </span>
              <button onClick={handleTextSubmit} style={btnNext}>
                {lang === "en" ? "Next" : "下一题"}
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.78rem",
          color: "#64748b",
          gap: "0.5rem",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => goBackItem()}
          disabled={currentIndex === 0}
          style={{
            background: "transparent",
            border: "none",
            padding: "0.25rem 0",
            color: currentIndex > 0 ? "#2563eb" : "#cbd5e1",
            cursor: currentIndex > 0 ? "pointer" : "default",
            fontSize: "0.8rem",
          }}
        >
          ← 返回上一题
        </button>
        <span>{hintText}</span>
        {existingResponse ? (
          <button
            type="button"
            onClick={() => advanceItem()}
            style={{
              background: "transparent",
              border: "none",
              padding: "0.25rem 0",
              color: "#2563eb",
              cursor: "pointer",
              fontSize: "0.8rem",
            }}
          >
            跳过 / 下一题 →
          </button>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

const btnNext: React.CSSProperties = {
  padding: "0.6rem 1.5rem",
  background: "#2563eb",
  color: "#fff",
  border: "none",
  borderRadius: "0.5rem",
  cursor: "pointer",
  fontSize: "0.875rem",
  fontWeight: 600,
};
