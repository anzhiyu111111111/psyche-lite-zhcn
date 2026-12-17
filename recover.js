(() => {
  "use strict";

  function isPlainObject(value) {
    return value !== null && typeof value === "object" &&
      Object.getPrototypeOf(value) === Object.prototype;
  }

  // Fixed-form results need at least one response to be recomputed. With no
  // responses, only result-only scoring can succeed; mirror its structural
  // checks here while leaving scale membership to the instrument registry.
  function hasPossibleResultOnlyScores(scores) {
    if (scores.length === 0) return false;
    const seen = new Set();
    for (const score of scores) {
      if (!isPlainObject(score) || typeof score.scaleId !== "string" || score.scaleId.length === 0 ||
          seen.has(score.scaleId) || (score.source !== "cat" && score.source !== "fixed-form") ||
          !Number.isFinite(score.raw) || !Number.isFinite(score.normalized) ||
          !Number.isInteger(score.itemCount) || score.itemCount < 0) {
        return false;
      }
      if (score.source === "cat" &&
          (!Number.isFinite(score.theta) || !Number.isFinite(score.se) || score.se <= 0)) {
        return false;
      }
      seen.add(score.scaleId);
    }
    return true;
  }

  // Mirror the registry-independent rejection checks in store.ts. Import repairs
  // metadata, so timestamps and instrumentId are deliberately not required here.
  function hasImportableUnitStructure(unit) {
    if (!isPlainObject(unit) || !isPlainObject(unit.sessions) || !isPlainObject(unit.results)) {
      return false;
    }
    for (const session of Object.values(unit.sessions)) {
      if (!isPlainObject(session) || !Array.isArray(session.responses)) return false;
      const seen = new Set();
      for (const response of session.responses) {
        if (!isPlainObject(response) || typeof response.itemId !== "string" || seen.has(response.itemId)) {
          return false;
        }
        const value = response.value;
        if (typeof value !== "string" && !(typeof value === "number" && Number.isFinite(value))) {
          return false;
        }
        seen.add(response.itemId);
      }
    }
    for (const [id, result] of Object.entries(unit.results)) {
      if (!isPlainObject(result) || !Array.isArray(result.scores) || !Object.hasOwn(unit.sessions, id)) {
        return false;
      }
      if (unit.sessions[id].responses.length === 0 && !hasPossibleResultOnlyScores(result.scores)) {
        return false;
      }
    }
    // Dropping any session, response or result changes the counts that Import
    // compares. Item membership/value rules and fixed/adaptive scoring require
    // the registry; fixed-form imports ignore the contents of serialized scores.
    return true;
  }

  function initializeRecovery() {
    const statusEl = document.getElementById("status");
    const actionsEl = document.getElementById("actions");
    const previewEl = document.getElementById("preview");
    const downloadButton = document.getElementById("download-data");
    const copyButton = document.getElementById("copy-data");
    let recoveredData = null;
    let sessions = {};
    let results = {};
    let hasSavedData = false;
    let mainStoreUnreadable = false;
    const keptAsideUnits = {};
    const unreadableKeptAside = {};
    const keptAsideReadFailed = [];
    // Snapshot names before reading values: a failed read must not hide later keys.
    const keptAsideKeys = [];
    const keyCount = localStorage.length;
    for (let i = 0; i < keyCount; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("psyche-store-unsaved-")) keptAsideKeys.push(key);
    }
    for (const key of keptAsideKeys) {
      let value;
      try {
        value = localStorage.getItem(key);
      } catch {
        keptAsideReadFailed.push(key);
        continue;
      }
      // A key removed after the snapshot has no remaining value to preserve.
      if (value === null) continue;
      try {
        const unit = JSON.parse(value);
        if (hasImportableUnitStructure(unit)) {
          keptAsideUnits[key] = unit;
        } else {
          unreadableKeptAside[key] = value;
        }
      } catch {
        unreadableKeptAside[key] = value;
      }
    }

    const raw = localStorage.getItem("psyche-store");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        const state = parsed.state ?? parsed;
        sessions = state.sessions || {};
        results = state.results || {};
        const sessionCount = Object.keys(sessions).length;
        const resultCount = Object.keys(results).length;

        if (sessionCount > 0 || resultCount > 0) {
          hasSavedData = true;

          statusEl.textContent = "";
          const found = document.createElement("p");
          found.className = "success";
          found.textContent = `Found data at ${window.location.origin}!`;
          const counts = document.createElement("p");
          counts.textContent = `${sessionCount} sessions, ${resultCount} completed results`;
          const completed = document.createElement("p");
          completed.textContent = `Completed instruments: ${Object.keys(results).join(", ") || "none"}`;
          const inProgress = document.createElement("p");
          inProgress.textContent = `In-progress instruments: ${Object.keys(sessions).filter((key) => !results[key]).join(", ") || "none"}`;
          statusEl.append(found, counts, completed, inProgress);
        } else {
          statusEl.textContent = "Store exists but has no test data.";
          statusEl.className = "error";
        }
      } catch (error) {
        sessions = {};
        results = {};
        mainStoreUnreadable = true;
        statusEl.textContent = `Failed to parse store: ${error instanceof Error ? error.message : "unknown error"}`;
        statusEl.className = "error";
        const showButton = document.createElement("button");
        showButton.type = "button";
        showButton.textContent = "Show raw data";
        showButton.addEventListener("click", () => {
          previewEl.textContent = raw;
          showButton.remove();
        });
        statusEl.append(document.createElement("br"), showButton);
      }
    } else {
      statusEl.textContent = `No psyche-store found at ${window.location.origin}`;
      statusEl.className = "error";
    }

    if (hasSavedData || keptAsideKeys.length > 0) {
      const unreadableCount = Object.keys(unreadableKeptAside).length;
      const includedCount = Object.keys(keptAsideUnits).length + unreadableCount;
      if (keptAsideKeys.length > 0) {
        const notice = document.createElement("p");
        if (mainStoreUnreadable) {
          notice.textContent = `The download holds only the kept-aside answers (${includedCount} sets), not the unreadable main store.`;
        } else if (!hasSavedData) {
          statusEl.textContent = "";
          statusEl.classList.remove("error");
          notice.textContent = includedCount > 0
            ? `No saved test data was found, but ${includedCount} kept-aside sets were found and are in the download.`
            : "No saved test data was found. No kept-aside answers could be included in the download.";
        } else {
          notice.textContent = `${keptAsideKeys.length} sets of answers were kept aside.`;
        }
        if (Object.keys(keptAsideUnits).length > 0) {
          notice.textContent += " The download carries readable sets so Import restores them kept aside.";
        }
        statusEl.append(notice);
      }
      if (unreadableCount > 0) {
        const warning = document.createElement("p");
        warning.className = "error";
        warning.textContent = `${unreadableCount} kept-aside entries are unreadable. The download preserves their raw values in unreadableKeptAside, but Import cannot restore these entries.`;
        statusEl.append(warning);
      }
      if (keptAsideReadFailed.length > 0) {
        const warning = document.createElement("p");
        warning.className = "error";
        warning.textContent = `${keptAsideReadFailed.length} kept-aside entries could not be read. Their contents are NOT in the download and remain only in this browser's storage, which should not be cleared. Their key names are listed in keptAsideReadFailed.`;
        statusEl.append(warning);
      }
      recoveredData = {
        sessions: hasSavedData ? sessions : {},
        results: hasSavedData ? results : {},
        keptAsideUnits,
        ...(unreadableCount > 0 && { unreadableKeptAside }),
        ...(keptAsideReadFailed.length > 0 && { keptAsideReadFailed }),
        recoveredFrom: window.location.origin,
        recoveredAt: Date.now(),
      };
      actionsEl.style.display = "block";
      previewEl.textContent = JSON.stringify(recoveredData, null, 2);
    }

    downloadButton.addEventListener("click", () => {
      if (!recoveredData) return;
      const blob = new Blob([JSON.stringify(recoveredData, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `psyche-recovered-${window.location.port}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    });

    copyButton.addEventListener("click", () => {
      if (!recoveredData) return;
      const approved = confirm(
        "This copies your full test data (including any free-text answers) to the system clipboard, where other applications may read it. Continue?",
      );
      if (!approved) return;
      navigator.clipboard
        .writeText(JSON.stringify(recoveredData, null, 2))
        .then(() => alert("Copied to clipboard!"))
        .catch((error) =>
          alert(
            `Copy failed: ${error && error.message ? error.message : "clipboard permission denied"}. Use Download Data instead.`,
          ),
        );
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeRecovery, { once: true });
  } else {
    initializeRecovery();
  }
})();
