/**
 * Shared item display component for Likert and binary response widgets.
 * Used by both TestRunner (fixed-form) and AdaptiveTestRunner (CAT).
 */

import { LikertScale } from "./LikertScale";
import { tItem, tItemEnSub, tLabel, useLang } from "../i18n";

interface TestItemDisplayProps {
  /** Item text to display */
  text: string;
  /** Response format */
  responseType: "likert" | "binary";
  /** Likert range (required for likert type) */
  likertMin?: number;
  likertMax?: number;
  likertLabels?: string[];
  /** Binary labels (required for binary type) */
  binaryLabels?: [string, string];
  /** Currently selected value (null if unanswered) */
  selectedValue: number | null;
  /** Callback when a response is selected */
  onSelect: (value: number) => void;
  /** Instruction text override */
  instruction?: string;
}

export function TestItemDisplay({
  text,
  responseType,
  likertMin = 1,
  likertMax = 5,
  likertLabels,
  binaryLabels = ["True", "False"],
  selectedValue,
  onSelect,
  instruction,
}: TestItemDisplayProps) {
  const [lang] = useLang();
  const displayItemText = tItem(text, lang);
  const subItemText = tItemEnSub(text, lang);
  const defaultInstruction =
    lang === "en"
      ? (responseType === "likert"
          ? "How accurately does this describe you?"
          : "Is this true or false for you?")
      : responseType === "likert"
        ? "这项描述有多符合您的情况？"
        : "这项描述对您来说是否正确？";

  const localizedLikertLabels = (likertLabels ?? []).map((l) => tLabel(l, lang));
  const localizedBinaryLabels = binaryLabels.map((l) => tLabel(l, lang));

  return (
    <div style={{ textAlign: "center", padding: "2rem 1rem", marginBottom: "1.5rem" }}>
      <p style={{ fontSize: "0.875rem", color: "#6b7280", marginBottom: "0.5rem" }}>
        {instruction ?? defaultInstruction}
      </p>
      <p style={{ fontSize: "1.5rem", fontWeight: 500, margin: subItemText ? "1rem 0 0.5rem" : "1rem 0 2rem" }}>
        {displayItemText}
      </p>
      {subItemText && (
        <p style={{ fontSize: "0.95rem", color: "#6b7280", margin: "0 0 2rem" }}>
          {subItemText}
        </p>
      )}

      {responseType === "likert" && (
        <LikertScale
          min={likertMin}
          max={likertMax}
          labels={localizedLikertLabels}
          value={selectedValue}
          onChange={onSelect}
        />
      )}

      {responseType === "binary" && (
        <div style={{ display: "flex", gap: "1rem", justifyContent: "center" }}>
          {localizedBinaryLabels.map((label, idx) => {
            const btnValue = idx === 0 ? 1 : 0;
            const isSelected = selectedValue === btnValue;
            return (
              <button
                key={`${idx}-${label}`}
                onClick={() => onSelect(btnValue)}
                style={{
                  padding: "1rem 2.5rem",
                  border: isSelected ? "2px solid #2563eb" : "2px solid #d1d5db",
                  borderRadius: "0.5rem",
                  background: isSelected ? "#2563eb" : "#fff",
                  color: isSelected ? "#fff" : "#374151",
                  cursor: "pointer",
                  fontSize: "1.125rem",
                  fontWeight: isSelected ? 600 : 400,
                  minWidth: "140px",
                  transition: "all 0.15s",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: isSelected ? "#dbeafe" : "#9ca3af" }}>
                  {idx === 0 ? "T / 1" : "F / 2"}
                </div>
                <div>{label}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
