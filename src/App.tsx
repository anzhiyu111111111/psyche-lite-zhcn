import { useEffect, useRef, useState } from "react";
import { usePsycheStore } from "./state/store";
import { getInstrument } from "./instruments/registry";
import { TestRunner } from "./components/TestRunner";
import { ResultsViewer } from "./components/ResultsViewer";
import { GUIDED_LITE_ORDER, computeGuidedProgress } from "./instruments/guidedLite";
import type { InstrumentResult } from "./instruments/types";
import { tInst, useLang } from "./i18n";
import { LangSwitcher } from "./i18n/LangSwitcher";
import {
  loadSubmissionMeta,
  saveSubmissionMeta,
  resetSubmissionMeta,
  submitAssessmentToWorker,
  type SubmissionMetaState,
} from "./lib/submission";

// Bundle only Lite instruments for lightweight mobile loading
import "./instruments/init-lite";

type Screen = "welcome" | "overview" | "summary";

export default function App() {
  const [lang] = useLang();
  const activeId = usePsycheStore((s) => s.activeInstrumentId);
  const results = usePsycheStore((s) => s.results);
  const sessions = usePsycheStore((s) => s.sessions);
  const selectedTier = usePsycheStore((s) => s.selectedTier);
  const setTier = usePsycheStore((s) => s.setTier);
  const startInstrument = usePsycheStore((s) => s.startInstrument);
  const setActiveInstrument = usePsycheStore((s) => s.setActiveInstrument);
  const resetInstrument = usePsycheStore((s) => s.resetInstrument);
  const exportData = usePsycheStore((s) => s.exportData);
  const storageError = usePsycheStore((s) => s.storageError);
  const clearStorageError = usePsycheStore((s) => s.clearStorageError);

  const [meta, setMeta] = useState<SubmissionMetaState>(() => loadSubmissionMeta());
  const [consentChecked, setConsentChecked] = useState<boolean>(() => loadSubmissionMeta().consentAccepted);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>(() => {
    const initialMeta = loadSubmissionMeta();
    return initialMeta.consentAccepted ? "overview" : "welcome";
  });

  const autoSubmittedRef = useRef(false);

  // Ensure tier metadata records "lite" cleanly
  useEffect(() => {
    if (selectedTier !== "lite") {
      setTier("lite");
    }
  }, [selectedTier, setTier]);

  const progress = computeGuidedProgress(sessions, results);

  const handleDownloadJson = () => {
    const json = exportData();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `psyche-lite-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggerSubmit = async (currentMeta: SubmissionMetaState) => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const res = await submitAssessmentToWorker(exportData(), currentMeta);
    setSubmitting(false);
    if (res.ok) {
      const updated: SubmissionMetaState = {
        ...currentMeta,
        submittedReceipt: { submissionId: res.submissionId, receivedAt: res.receivedAt },
      };
      setMeta(updated);
      saveSubmissionMeta(updated);
    } else {
      setSubmitError(res.error);
    }
  };

  // Auto-submit once when all 14 modules are completed and consent is given
  useEffect(() => {
    if (
      progress.allCompleted &&
      meta.consentAccepted &&
      !meta.submittedReceipt &&
      !autoSubmittedRef.current &&
      !activeId
    ) {
      autoSubmittedRef.current = true;
      setScreen("summary");
      void triggerSubmit(meta);
    }
  }, [progress.allCompleted, meta, activeId]);

  const handleBeginGuided = () => {
    const nowIso = meta.consentAcceptedAt || new Date().toISOString();
    const updated: SubmissionMetaState = {
      ...meta,
      consentAccepted: true,
      consentAcceptedAt: nowIso,
    };
    setMeta(updated);
    saveSubmissionMeta(updated);

    if (progress.nextIncompleteId) {
      startInstrument(progress.nextIncompleteId);
    } else {
      setScreen("summary");
      if (!updated.submittedReceipt) {
        void triggerSubmit(updated);
      }
    }
  };

  const handleResetAll = () => {
    if (!window.confirm("确定要清空当前浏览器中的所有作答记录并重新开始吗？")) return;
    for (const id of GUIDED_LITE_ORDER) {
      resetInstrument(id);
    }
    setActiveInstrument(null);
    autoSubmittedRef.current = false;
    setSubmitError(null);
    const fresh = resetSubmissionMeta();
    setMeta(fresh);
    setConsentChecked(false);
    setScreen("welcome");
  };

  const storageBanner = storageError && (
    <div
      role="alert"
      style={{
        margin: "0.75rem auto",
        maxWidth: 720,
        padding: "0.75rem 1rem",
        background: "#fef2f2",
        border: "1px solid #fecaca",
        borderRadius: "0.5rem",
        color: "#991b1b",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "0.75rem",
        fontSize: "0.85rem",
      }}
    >
      <span>{storageError}</span>
      <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
        <button onClick={handleDownloadJson} style={btnSecondary}>立即下载备份</button>
        <button onClick={clearStorageError} style={btnLink}>关闭</button>
      </div>
    </div>
  );

  // Active TestRunner screen (Guided Sequential Flow)
  if (activeId) {
    const modIdx = Math.max(0, GUIDED_LITE_ORDER.indexOf(activeId));
    const remainingIds = GUIDED_LITE_ORDER.slice(modIdx + 1).filter((id) => !results[id]);
    const nextId = remainingIds[0] ?? GUIDED_LITE_ORDER.find((id) => id !== activeId && !results[id]);
    const nextInst = nextId ? getInstrument(nextId)?.instrument : undefined;

    const handleScoredAdvance = (_result: InstrumentResult) => {
      // Wait for store state update, then advance cleanly
      const updatedResults = usePsycheStore.getState().results;
      const afterIds = GUIDED_LITE_ORDER.filter((id) => !updatedResults[id]);
      if (afterIds.length > 0) {
        startInstrument(afterIds[0]!);
      } else {
        setActiveInstrument(null);
        setScreen("summary");
      }
    };

    return (
      <div>
        {storageBanner}
        <TestRunner
          guidedMeta={{
            moduleIndex: modIdx,
            moduleCount: GUIDED_LITE_ORDER.length,
            overallAnswered: progress.answeredItems,
            overallTotal: progress.totalItems,
            isLastModule: !nextId,
            nextModuleName: nextInst ? tInst(nextInst, lang).shortName : undefined,
            onScoredAdvance: handleScoredAdvance,
            onShowOverview: () => {
              setActiveInstrument(null);
              setScreen("overview");
            },
          }}
        />
      </div>
    );
  }

  // Screen 1: Welcome & Explicit Consent
  if (screen === "welcome") {
    const hasProgress = progress.answeredItems > 0;
    return (
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "1.5rem 1rem 3rem" }}>
        {storageBanner}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "1rem",
            padding: "1.75rem 1.5rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#2563eb", letterSpacing: "0.04em" }}>
              PSYCHE · 全维度心理评估（简体中文精简版）
            </span>
            <LangSwitcher />
          </div>

          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.5rem", color: "#0f172a" }}>
            深度性格、依恋与认知评估
          </h1>
          <p style={{ margin: "0 0 1.25rem", color: "#475569", fontSize: "0.95rem", lineHeight: 1.65 }}>
            本测评整合了 <strong>14 项心理学标准化量表（共 {progress.totalItems} 题，约 20–25 分钟）</strong>，涵盖五大性格、亲密依恋风格、共情能力、认知思维偏好、情绪状态及开放反思问答。系统会自动保存每道题进度，中途离开或切出微信后再回来可无缝继续。
          </p>

          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #cbd5e1",
              borderRadius: "0.75rem",
              padding: "1rem 1.15rem",
              marginBottom: "1.25rem",
              fontSize: "0.875rem",
              color: "#334155",
              lineHeight: 1.65,
            }}
          >
            <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: "0.35rem" }}>
              授权说明与作答提示
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
              <li>您的作答与评分实时保存在本地浏览器中。</li>
              <li><strong>结果提交方式</strong>：全部 {progress.totalModules} 部分完成并确认后，系统将通过加密 HTTPS 通道自动将完整测评结果发送给本次邀请您测试的发起人，<strong>您无需手动下载或回传文件</strong>。</li>
              <li>提交完成后，页面也会立即为您展示个人维度图表总结；量表结果仅作自我探索与性格了解参考，不构成医疗或心理诊断。</li>
              <li>没有“标准答案”或好坏之分，按平时最真实的反应直觉作答即可。</li>
            </ul>
          </div>

          <div style={{ marginBottom: "1.1rem" }}>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#1e293b", marginBottom: "0.4rem" }}>
              您的称呼或代号（选填，方便区分记录）
            </label>
            <input
              type="text"
              value={meta.respondentLabel}
              maxLength={40}
              placeholder="例如：你的昵称（留空则记为匿名）"
              onChange={(e) => {
                const updated = { ...meta, respondentLabel: e.target.value };
                setMeta(updated);
                saveSubmissionMeta(updated);
              }}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "0.65rem 0.85rem",
                borderRadius: "0.5rem",
                border: "1.5px solid #cbd5e1",
                fontSize: "0.95rem",
              }}
            />
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.6rem",
              fontSize: "0.875rem",
              color: "#0f172a",
              marginBottom: "1.25rem",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              style={{ marginTop: "0.2rem", width: 18, height: 18, accentColor: "#2563eb" }}
            />
            <span>
              我已阅读上述说明，知晓并同意在全部完成提交后，将测评结果自动传送给本次测评邀请人。
            </span>
          </label>

          <button
            disabled={!consentChecked}
            onClick={handleBeginGuided}
            style={{
              width: "100%",
              padding: "0.9rem 1.25rem",
              borderRadius: "0.625rem",
              border: "none",
              background: consentChecked ? "#2563eb" : "#94a3b8",
              color: "#ffffff",
              fontSize: "1rem",
              fontWeight: 600,
              cursor: consentChecked ? "pointer" : "not-allowed",
            }}
          >
            {hasProgress
              ? `继续上次进度（已完成 ${progress.answeredItems} / ${progress.totalItems} 题）`
              : `同意并开始测评（共 ${progress.totalModules} 部分 · ${progress.totalItems} 题）`}
          </button>
        </div>
      </div>
    );
  }

  // Screen 3: Summary & Auto-Submit Result Screen
  if (screen === "summary" || progress.allCompleted) {
    return (
      <div style={{ maxWidth: 820, margin: "0 auto", padding: "1.5rem 1rem 3rem" }}>
        {storageBanner}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "1rem",
            padding: "1.5rem",
            marginBottom: "1.5rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            <h1 style={{ margin: 0, fontSize: "1.4rem" }}>测评完成与结果总览</h1>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <button onClick={() => setScreen("overview")} style={btnSecondary}>查看各模块列表</button>
              <button onClick={handleDownloadJson} style={btnSecondary}>下载 JSON 备份</button>
            </div>
          </div>

          {submitting && (
            <div style={{ padding: "1rem", borderRadius: "0.75rem", background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e40af", fontSize: "0.9rem" }}>
              正在通过加密通道自动提交您的完整结果给邀请人，请稍候...
            </div>
          )}

          {meta.submittedReceipt && !submitting && (
            <div style={{ padding: "1rem 1.15rem", borderRadius: "0.75rem", background: "#f0fdf4", border: "1px solid #86efac", color: "#166534", fontSize: "0.9rem", lineHeight: 1.6 }}>
              <strong>已完成并自动提交给邀请人！</strong><br />
              对方可直接读取您的完整测评记录，<strong>您无需再手动发送或上传任何文件</strong>。<br />
              <span style={{ fontSize: "0.78rem", color: "#15803d" }}>
                回执编号：{meta.submittedReceipt.submissionId.slice(0, 8)} · 提交时间：{new Date(meta.submittedReceipt.receivedAt).toLocaleString()}
              </span>
            </div>
          )}

          {submitError && !submitting && (
            <div style={{ padding: "1rem 1.15rem", borderRadius: "0.75rem", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "0.9rem", lineHeight: 1.6 }}>
              <strong>自动上传暂时未能成功：</strong>{submitError}
              <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <button onClick={() => void triggerSubmit(meta)} style={btnPrimary}>点击重试自动提交</button>
                <button onClick={handleDownloadJson} style={btnSecondary}>备用：下载 JSON 文件发送</button>
              </div>
            </div>
          )}

          {!progress.allCompleted && !meta.submittedReceipt && (
            <div style={{ marginTop: "1rem", padding: "0.85rem 1rem", borderRadius: "0.75rem", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span>尚有 {progress.totalModules - progress.completedModules} 个模块未完成，完成后系统将自动提交给邀请人。</span>
              {progress.nextIncompleteId && (
                <button onClick={() => startInstrument(progress.nextIncompleteId!)} style={btnPrimary}>
                  继续未完成部分
                </button>
              )}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
          {GUIDED_LITE_ORDER.map((id) =>
            results[id] ? (
              <div
                key={id}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "0.875rem",
                  padding: "1.25rem",
                }}
              >
                <ResultsViewer result={results[id]!} />
              </div>
            ) : null
          )}
        </div>

        <div style={{ marginTop: "2rem", textAlign: "center" }}>
          <button onClick={handleResetAll} style={{ ...btnSecondary, color: "#dc2626", borderColor: "#fecaca" }}>
            清空本地数据并重新测试
          </button>
        </div>
      </div>
    );
  }

  // Screen 2: Guided Module Overview (when paused / inspecting progress)
  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "1.5rem 1rem 3rem" }}>
      {storageBanner}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.35rem" }}>测评进度总览</h1>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "#64748b" }}>
            已完成 {progress.completedModules} / {progress.totalModules} 个模块（{progress.answeredItems} / {progress.totalItems} 题）
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <LangSwitcher />
          {progress.nextIncompleteId ? (
            <button onClick={() => startInstrument(progress.nextIncompleteId!)} style={btnPrimary}>
              继续连贯作答
            </button>
          ) : (
            <button onClick={() => setScreen("summary")} style={btnPrimary}>
              查看结果与提交状态
            </button>
          )}
          <button onClick={handleDownloadJson} style={btnSecondary}>导出 JSON</button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
        {GUIDED_LITE_ORDER.map((id, idx) => {
          const reg = getInstrument(id);
          if (!reg) return null;
          const { instrument: inst } = reg;
          const done = Boolean(results[id]);
          const sess = sessions[id];
          const answered = sess?.responses.length ?? 0;
          const instText = tInst(inst, lang);

          return (
            <div
              key={id}
              style={{
                background: "#ffffff",
                padding: "0.9rem 1.1rem",
                border: "1px solid #e2e8f0",
                borderRadius: "0.75rem",
                borderLeft: `4px solid ${done ? "#10b981" : answered > 0 ? "#f59e0b" : "#cbd5e1"}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: "#0f172a" }}>
                  {idx + 1}. {instText.name}
                  <span style={{ marginLeft: "0.5rem", fontSize: "0.78rem", color: "#64748b", fontWeight: 400 }}>
                    ({inst.itemCount} 题)
                  </span>
                </div>
                <div style={{ fontSize: "0.78rem", color: done ? "#059669" : answered > 0 ? "#d97706" : "#64748b", marginTop: "0.2rem" }}>
                  {done ? "已完成" : answered > 0 ? `进行中：已答 ${answered} / ${inst.itemCount} 题` : "待作答"}
                </div>
              </div>
              {done ? (
                <button onClick={() => resetInstrument(id)} style={btnSecondary}>重测本项</button>
              ) : (
                <button onClick={() => startInstrument(id)} style={btnPrimary}>
                  {answered > 0 ? "继续" : "开始"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <button onClick={() => setScreen("welcome")} style={btnLink}>← 查看授权说明</button>
        <button onClick={handleResetAll} style={{ ...btnSecondary, color: "#dc2626", borderColor: "#fecaca" }}>
          清空全部作答进度
        </button>
      </div>
    </div>
  );
}

const btnPrimary: React.CSSProperties = {
  padding: "0.55rem 1rem",
  background: "#2563eb",
  color: "#fff",
  border: "none",
  borderRadius: "0.5rem",
  cursor: "pointer",
  fontSize: "0.875rem",
  fontWeight: 600,
};

const btnSecondary: React.CSSProperties = {
  padding: "0.55rem 0.95rem",
  background: "#ffffff",
  color: "#334155",
  border: "1px solid #cbd5e1",
  borderRadius: "0.5rem",
  cursor: "pointer",
  fontSize: "0.85rem",
};

const btnLink: React.CSSProperties = {
  padding: "0.25rem 0",
  background: "transparent",
  color: "#2563eb",
  border: "none",
  cursor: "pointer",
  fontSize: "0.875rem",
};
