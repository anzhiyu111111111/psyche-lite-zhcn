export function resolveIntakeSubmitUrl(hostname?: string): string {
  if (import.meta.env.VITE_INTAKE_URL) {
    return import.meta.env.VITE_INTAKE_URL;
  }
  const host =
    typeof hostname === "string"
      ? hostname
      : typeof window !== "undefined"
        ? window.location.hostname
        : "";
  if (host.endsWith(".workers.dev")) {
    return "/submit";
  }
  return "https://psyche-intake.aionios1121.workers.dev/submit";
}

export const INTAKE_SUBMIT_URL = resolveIntakeSubmitUrl();

const META_STORAGE_KEY = "psyche_lite_zhcn_submission_meta_v1";

export interface SubmissionMetaState {
  submissionId: string;
  respondentLabel: string;
  consentAccepted: boolean;
  consentAcceptedAt: string | null;
  submittedReceipt: {
    submissionId: string;
    receivedAt: string;
  } | null;
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-" + Date.now().toString(16).padStart(12, "0");
}

export function loadSubmissionMeta(): SubmissionMetaState {
  const fallback: SubmissionMetaState = {
    submissionId: generateUuid(),
    respondentLabel: "",
    consentAccepted: false,
    consentAcceptedAt: null,
    submittedReceipt: null,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<SubmissionMetaState>;
    return {
      submissionId: typeof parsed.submissionId === "string" && parsed.submissionId ? parsed.submissionId : fallback.submissionId,
      respondentLabel: typeof parsed.respondentLabel === "string" ? parsed.respondentLabel : "",
      consentAccepted: Boolean(parsed.consentAccepted),
      consentAcceptedAt: typeof parsed.consentAcceptedAt === "string" ? parsed.consentAcceptedAt : null,
      submittedReceipt:
        parsed.submittedReceipt && typeof parsed.submittedReceipt.submissionId === "string"
          ? parsed.submittedReceipt
          : null,
    };
  } catch {
    return fallback;
  }
}

export function saveSubmissionMeta(meta: SubmissionMetaState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function resetSubmissionMeta(): SubmissionMetaState {
  const fresh: SubmissionMetaState = {
    submissionId: generateUuid(),
    respondentLabel: "",
    consentAccepted: false,
    consentAcceptedAt: null,
    submittedReceipt: null,
  };
  saveSubmissionMeta(fresh);
  return fresh;
}

export async function submitAssessmentToWorker(
  exportJsonText: string,
  meta: SubmissionMetaState,
): Promise<{ ok: true; submissionId: string; receivedAt: string } | { ok: false; error: string }> {
  if (!meta.consentAccepted) {
    return { ok: false, error: "需先勾选同意提交授权条款。" };
  }
  let baseData: Record<string, unknown>;
  try {
    baseData = JSON.parse(exportJsonText) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "本地作答 JSON 序列化失败。" };
  }

  const payload = {
    ...baseData,
    submissionMeta: {
      submissionId: meta.submissionId,
      respondentLabel: meta.respondentLabel.trim() || "匿名受测者",
      consentAccepted: true,
      consentAcceptedAt: meta.consentAcceptedAt || new Date().toISOString(),
      submittedAt: new Date().toISOString(),
      locale: "zh-CN",
      battery: "lite-14-guided",
    },
  };

  try {
    const resp = await fetch(INTAKE_SUBMIT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await resp.json().catch(() => ({}))) as { ok?: boolean; submissionId?: string; receivedAt?: string; error?: string };
    if (!resp.ok || !body.ok || !body.submissionId) {
      return { ok: false, error: body.error || `服务器返回状态 ${resp.status}` };
    }
    return {
      ok: true,
      submissionId: body.submissionId,
      receivedAt: body.receivedAt || new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `网络请求失败：${msg}` };
  }
}
