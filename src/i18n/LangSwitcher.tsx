import { useLang, type LangMode } from "./index";

const OPTIONS: { mode: LangMode; label: string; title: string }[] = [
  { mode: "zh", label: "简体中文", title: "显示简体中文接口与题目" },
  { mode: "bilingual", label: "双语对照", title: "中文为主，并同时显示英文原文" },
  { mode: "en", label: "English", title: "Switch to original English" },
];

export function LangSwitcher() {
  const [lang, setLang] = useLang();

  return (
    <div
      role="group"
      aria-label="语言切换 / Language"
      style={{
        display: "inline-flex",
        borderRadius: "0.375rem",
        border: "1px solid #d1d5db",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      {OPTIONS.map((opt, idx) => {
        const isActive = lang === opt.mode;
        return (
          <button
            key={opt.mode}
            type="button"
            onClick={() => setLang(opt.mode)}
            title={opt.title}
            aria-pressed={isActive}
            style={{
              padding: "0.35rem 0.65rem",
              background: isActive ? "#1e293b" : "#fff",
              color: isActive ? "#fff" : "#374151",
              border: "none",
              borderRight: idx < OPTIONS.length - 1 ? "1px solid #d1d5db" : "none",
              cursor: "pointer",
              fontSize: "0.75rem",
              fontWeight: isActive ? 600 : 400,
              whiteSpace: "nowrap",
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
