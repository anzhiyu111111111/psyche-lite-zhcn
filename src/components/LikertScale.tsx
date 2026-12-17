interface LikertScaleProps {
  itemKey?: string;
  min: number;
  max: number;
  labels: string[];
  value: number | null;
  onChange: (value: number) => void;
}

// Keyboard shortcuts are handled by TestRunner to avoid duplicate listeners.
export function LikertScale({ itemKey, min, max, labels, value, onChange }: LikertScaleProps) {
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i);

  return (
    <div style={{ display: "flex", gap: "0.5rem", justifyContent: "center", flexWrap: "wrap" }}>
      {options.map((opt, idx) => {
        const isSelected = value === opt;
        const label = labels[idx] ?? String(opt);

        return (
          <button
            key={`${itemKey ?? "opt"}-${opt}`}
            type="button"
            onClick={() => onChange(opt)}
            style={{
              padding: "0.7rem 0.75rem",
              border: isSelected ? "2px solid #2563eb" : "1.5px solid #cbd5e1",
              borderRadius: "0.625rem",
              background: isSelected ? "#2563eb" : "#ffffff",
              color: isSelected ? "#ffffff" : "#1e293b",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: isSelected ? 600 : 400,
              flex: "1 1 92px",
              maxWidth: "145px",
              minHeight: "64px",
              touchAction: "manipulation",
              WebkitTapHighlightColor: "transparent",
              userSelect: "none",
            }}
          >
            <div style={{ fontSize: "1.125rem", fontWeight: 700 }}>{opt}</div>
            <div style={{ fontSize: "0.75rem", marginTop: "0.2rem", lineHeight: 1.25 }}>{label}</div>
          </button>
        );
      })}
    </div>
  );
}
