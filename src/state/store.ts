import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { StateStorage } from "zustand/middleware";
import type {
  Instrument,
  InstrumentSession,
  InstrumentResult,
  ItemResponse,
  ScaleScore,
  Item,
  Tier,
} from "../instruments/types";
import { getInstrument, isKnownScaleId } from "../instruments/registry";

interface PsycheState {
  /** Active sessions keyed by instrument ID */
  sessions: Record<string, InstrumentSession>;
  /** Computed results keyed by instrument ID */
  results: Record<string, InstrumentResult>;
  /** Current instrument being taken */
  activeInstrumentId: string | null;
  /** Current item index within the active instrument */
  currentItemIndex: number;
  /** Selected tier for the instrument battery */
  selectedTier: Tier;

  // Actions
  setTier: (tier: Tier) => void;
  startInstrument: (instrumentId: string) => void;
  recordResponse: (response: ItemResponse) => void;
  advanceItem: () => void;
  jumpToItem: (index: number) => void;
  goBackItem: () => void;
  completeInstrument: (result: InstrumentResult) => void;
  setActiveInstrument: (id: string | null) => void;
  resetInstrument: (instrumentId: string) => void;
  exportData: () => string;
  importData: (json: string) => void;

  // ── Persistence health (psy-9) ──────────────────────────────
  /**
   * Set when a write to localStorage fails (typically QuotaExceededError).
   * Surfaced to the user — the page should prompt them to export their data.
   * Null when persistence is healthy. Cleared on the next successful write.
   */
  storageError: string | null;
  /** Approximate bytes the persisted store occupies in localStorage. */
  storageBytes: number;
  /** Dismiss the current storage error banner. */
  clearStorageError: () => void;
}

/** Storage key for the persisted store. Exported so UI can reference it. */
export const STORE_KEY = "psyche-store";

const STORAGE_UNAVAILABLE_ERROR =
  "Browser storage is unavailable — progress is temporary. Export your data now to avoid losing it.";

let storageUnavailable = false;
// Only an applied merge following a successful read makes persistence safe again.
let persistBlocked = false;
// Read outcome, not a second write-block flag: null also represents a failed read.
let persistedReadSucceeded = false;
const UNSAVED_PREFIX = `${STORE_KEY}-unsaved-`;
const UNSAVED_KEY = /^psyche-store-unsaved-((?:\d{4}|[+-]\d{6})-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)(?:-\d+)?$/;
type AssessmentUnits = Pick<PsycheState, "sessions" | "results">;
// Keep all recovered/imported backups exportable, even while storage is unavailable.
const keptAsideUnits: Record<string, AssessmentUnits> = Object.create(null);
const pendingKeptAsideKeys = new Set<string>();
const KEPT_ASIDE_NOTICE = "Imported answers were kept aside, not merged. Export includes them.";
const MEMORY_ONLY_NOTICE =
  "Answers were kept aside and are held only in this page's memory, not merged. Export your data now; browser storage has not saved these units.";
let keptAsideNotice: string | null = null;

function currentKeptAsideNotice(): string | null {
  return pendingKeptAsideKeys.size > 0 ? MEMORY_ONLY_NOTICE : keptAsideNotice;
}

/** Notices may add context, but only a successful write may clear a live warning. */
function appendStorageNotices(
  warning: string | null,
  ...notices: (string | null)[]
): string | null {
  for (const notice of notices) {
    if (notice && !warning?.includes(notice)) {
      warning = warning ? `${warning} ${notice}` : notice;
    }
  }
  return warning;
}

/** Maximum accepted length for free-text responses (chars). Enforced both on
 *  write (recordResponse) and on import (isValidResponseValue). */
export const MAX_TEXT_RESPONSE_LENGTH = 20000;

/** True if an error looks like a storage-quota failure across browsers. */
function isQuotaError(e: unknown): boolean {
  if (!(e instanceof DOMException)) return false;
  // Chrome/Safari throw name "QuotaExceededError"; Firefox legacy code 1014.
  return (
    e.name === "QuotaExceededError" ||
    e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e.code === 22 ||
    e.code === 1014
  );
}

/**
 * localStorage adapter that surfaces acquisition, read, write, and removal
 * failures instead of silently degrading to volatile memory. SSR remains a
 * deliberate no-op because no browser persistence exists there.
 */
function createQuotaAwareStorage(): StateStorage {
  // Re-entry guard: the health-field setState calls below would re-trigger a
  // persist write (→ setItem → setState → …). The guard reports health on the
  // outermost write only, breaking the recursion.
  let reporting = false;
  const report = (patch: Partial<PsycheState>) => {
    if (reporting) return;
    reporting = true;
    try {
      usePsycheStore.setState(patch as never);
    } finally {
      reporting = false;
    }
  };

  let unavailableReportQueued = false;
  const reportUnavailable = () => {
    storageUnavailable = true;
    if (reporting || unavailableReportQueued) return;
    unavailableReportQueued = true;
    queueMicrotask(() => {
      unavailableReportQueued = false;
      const current = usePsycheStore.getState().storageError;
      const warning = appendStorageNotices(current, currentKeptAsideNotice(), STORAGE_UNAVAILABLE_ERROR);
      if (current !== warning) {
        report({ storageError: warning, storageBytes: 0 });
      }
    });
  };

  const ls = (): Storage | null => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage;
    } catch {
      reportUnavailable();
      return null;
    }
  };

  return {
    getItem: (name) => {
      if (typeof window === "undefined") return null;
      try {
        const value = window.localStorage.getItem(name);
        persistedReadSucceeded = true;
        return value;
      } catch {
        persistBlocked = true;
        reportUnavailable();
        return null;
      }
    },
    setItem: (name, value) => {
      if (persistBlocked) return;
      const store = ls();
      if (!store) return;
      try {
        store.setItem(name, value);
        if (!reporting) flushKeptAsideUnits(store);
        // Success: clear any prior error and record approximate usage.
        storageUnavailable = false;
        report({ storageError: currentKeptAsideNotice(), storageBytes: value.length });
      } catch (e) {
        const msg = isQuotaError(e)
          ? "Browser storage is full — export your data to avoid losing progress."
          : "Could not save to browser storage. Export your data as a backup.";
        // Non-silent: write the error into state so the UI can show it.
        // We do NOT re-throw — re-throwing here propagates out of zustand's
        // persist write as an uncaught error; surfacing via state is the
        // user-visible signal we want.
        report({ storageError: appendStorageNotices(usePsycheStore.getState().storageError, currentKeptAsideNotice(), msg) });
      }
    },
    removeItem: (name) => {
      if (persistBlocked) return;
      const store = ls();
      if (!store) return;
      try {
        store.removeItem(name);
      } catch {
        reportUnavailable();
      }
    },
  };
}

export const usePsycheStore = create<PsycheState>()(
  persist(
    (set, get) => ({
      sessions: {},
      results: {},
      activeInstrumentId: null,
      currentItemIndex: 0,
      selectedTier: "standard",
      storageError: null,
      storageBytes: 0,

      clearStorageError: () => {
        const hadPendingBackups = pendingKeptAsideKeys.size > 0;
        if (storageUnavailable || persistBlocked) {
          probeBrowserStorage();
          if (storageUnavailable) {
            flushKeptAsideUnits();
            return;
          }
          if (persistBlocked) {
            usePsycheStore.persist.rehydrate();
            // Recovery must leave its kept-aside notice visible. A later,
            // explicit dismissal may clear it, without deleting the backup.
            if (!persistBlocked) {
              autoScoreCompleted();
              set((state) => ({ storageError: appendStorageNotices(state.storageError, currentKeptAsideNotice()) }));
            }
            return;
          }
        }
        flushKeptAsideUnits();
        if (hadPendingBackups) {
          set(() => ({ storageError: currentKeptAsideNotice() }));
          return;
        }
        keptAsideNotice = null;
        set(() => ({ storageError: null }));
      },

      setTier: (tier) => set(() => ({ selectedTier: tier })),

      startInstrument: (instrumentId) =>
        set((state) => ({
          activeInstrumentId: instrumentId,
          currentItemIndex: 0,
          sessions: {
            ...state.sessions,
            [instrumentId]: state.sessions[instrumentId] ?? {
              instrumentId,
              startedAt: Date.now(),
              responses: [],
            },
          },
        })),

      recordResponse: (response) =>
        set((state) => {
          const id = state.activeInstrumentId;
          if (!id) return state;
          const session = state.sessions[id];
          if (!session) return state;

          // Cap open-ended (text) responses on write so a single very long
          // answer can't blow the localStorage quota (psy-9).
          const capped: ItemResponse =
            typeof response.value === "string" &&
            response.value.length > MAX_TEXT_RESPONSE_LENGTH
              ? { ...response, value: response.value.slice(0, MAX_TEXT_RESPONSE_LENGTH) }
              : response;

          // Replace existing response for this item or append
          const existing = session.responses.findIndex(
            (r) => r.itemId === capped.itemId
          );
          const responses = [...session.responses];
          if (existing >= 0) {
            responses[existing] = capped;
          } else {
            responses.push(capped);
          }

          return {
            sessions: {
              ...state.sessions,
              [id]: { ...session, responses },
            },
          };
        }),

      advanceItem: () =>
        set((state) => ({
          currentItemIndex: state.currentItemIndex + 1,
        })),

      jumpToItem: (index) =>
        set(() => ({
          currentItemIndex: Math.max(0, Math.floor(index)),
        })),

      goBackItem: () =>
        set((state) => ({
          currentItemIndex: Math.max(0, state.currentItemIndex - 1),
        })),

      completeInstrument: (result) =>
        set((state) => {
          const id = state.activeInstrumentId;
          if (!id) return state;
          const session = state.sessions[id];
          if (!session) return state;

          return {
            activeInstrumentId: null,
            currentItemIndex: 0,
            sessions: {
              ...state.sessions,
              [id]: { ...session, completedAt: Date.now() },
            },
            results: {
              ...state.results,
              [id]: result,
            },
          };
        }),

      setActiveInstrument: (id) =>
        set(() => ({
          activeInstrumentId: id,
          currentItemIndex: 0,
        })),

      resetInstrument: (instrumentId) =>
        set((state) => {
          const { [instrumentId]: _s, ...sessions } = state.sessions;
          const { [instrumentId]: _r, ...results } = state.results;
          return { sessions, results };
        }),

      exportData: () => {
        const { sessions, results, selectedTier } = get();
        const backups: Record<string, unknown> = Object.create(null);
        const reservedKeys = new Set(Object.keys(keptAsideUnits));
        try {
          const storage = window.localStorage;
          for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (!key?.startsWith(UNSAVED_PREFIX)) continue;
            reservedKeys.add(key);
            try {
              const value = storage.getItem(key);
              if (value !== null) backups[key] = JSON.parse(value);
            } catch {
              // A corrupt or unreadable backup must not hide later good entries.
            }
          }
        } catch {
          // The cached copies remain exportable during another storage outage.
        }
        for (const [key, unit] of Object.entries(keptAsideUnits)) {
          let exportKey = key;
          if (Object.hasOwn(backups, key) && !sameUnit(backups[key], unit)) {
            const stem = keptAsideStem(key) ?? `${UNSAVED_PREFIX}${new Date().toISOString()}`;
            for (let suffix = 1; reservedKeys.has(exportKey); suffix++) {
              exportKey = `${stem}-${suffix}`;
            }
          }
          reservedKeys.add(exportKey);
          backups[exportKey] = unit;
        }
        return JSON.stringify({ sessions, results, selectedTier, keptAsideUnits: backups, exportedAt: Date.now() }, null, 2);
      },

      importData: (json) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(json);
        } catch {
          throw new Error("Invalid JSON");
        }
        if (
          !data ||
          typeof data !== "object" ||
          Array.isArray(data) ||
          !data.sessions ||
          typeof data.sessions !== "object" ||
          Array.isArray(data.sessions) ||
          !data.results ||
          typeof data.results !== "object" ||
          Array.isArray(data.results)
        ) {
          throw new Error("Invalid data: sessions and results must be objects");
        }
        if (
          data.selectedTier !== undefined &&
          data.selectedTier !== "lite" &&
          data.selectedTier !== "standard" &&
          data.selectedTier !== "heavy"
        ) {
          throw new Error("Invalid data: selectedTier must be lite, standard, or heavy");
        }

        // Validate imported payload BEFORE merging — import fails atomically
        // with a thrown Error; nothing is written to the store on failure.
        const importedSessions = sanitizeImportedSessions(
          data.sessions as Record<string, unknown>,
        );

        const importedKeptAside = sanitizeKeptAsideUnits(data.keptAsideUnits);

        // Merge with existing data (don't overwrite completed results)
        const currentState = get();
        const mergedSessions = structuredClone({
          ...importedSessions,
          ...currentState.sessions,
        });

        // Results are validated against the sessions they will actually sit
        // beside — the merged ones, since an existing session wins over an
        // imported one. A fixed-form result is recomputed from those
        // responses rather than read off the payload.
        const importedResults = sanitizeImportedResults(
          data.results as Record<string, unknown>,
          mergedSessions,
        );
        const mergedResults = structuredClone({
          ...importedResults,
          ...currentState.results,
        });

        // All payload validation and cloning finishes before any cache/storage change.
        if (Object.keys(importedKeptAside).length > 0) {
          restoreKeptAsideUnits(importedKeptAside);
          keptAsideNotice = KEPT_ASIDE_NOTICE;
        }
        flushKeptAsideUnits();
        const tier = data.selectedTier as Tier | undefined;
        set((state) => ({
          storageError: appendStorageNotices(
            state.storageError, currentKeptAsideNotice(),
            persistBlocked || storageUnavailable ? STORAGE_UNAVAILABLE_ERROR : null,
          ),
          sessions: mergedSessions, results: mergedResults, ...(tier && { selectedTier: tier }),
        }));
        // Auto-score any sessions that have all responses but no result
        autoScoreCompleted();
      },
    }),
    {
      name: STORE_KEY,
      // Quota-aware storage: surfaces QuotaExceededError to the user and
      // tracks approximate byte usage instead of failing silently (psy-9).
      storage: createJSONStorage(createQuotaAwareStorage),
      merge: (persistedState, currentState) => {
        if (!persistedReadSucceeded) return currentState;
        const saved = persistedState as Partial<PsycheState> | undefined;
        const merged = { ...currentState, ...saved };
        // Preserve normal hydration semantics. Only a failed read leaves an
        // outage window in which new in-memory assessments need reconciling.
        if (!persistBlocked || !saved) return merged;
        const savedIds = new Set([
          ...Object.keys(saved.sessions ?? {}), ...Object.keys(saved.results ?? {}),
        ]);
        const sessions = { ...saved.sessions };
        const results = { ...saved.results };
        const conflicts: AssessmentUnits = { sessions: {}, results: {} };
        let conflictCount = 0;
        for (const id of new Set([
          ...Object.keys(currentState.sessions), ...Object.keys(currentState.results),
        ])) {
          // A saved session OR result reserves the entire instrument unit.
          const savedUnitWins = savedIds.has(id);
          const target = savedUnitWins ? conflicts : { sessions, results };
          if (savedUnitWins) conflictCount++;
          if (currentState.sessions[id]) target.sessions[id] = currentState.sessions[id];
          if (currentState.results[id]) target.results[id] = currentState.results[id];
        }
        if (conflictCount > 0) {
          try {
            const storage = window.localStorage;
            const key = mintKeptAsideKey(storage);
            // Bypass the blocked adapter; never write the primary key here.
            storage.setItem(key, JSON.stringify(conflicts));
            keptAsideUnits[key] = conflicts;
          } catch (error) {
            usePsycheStore.setState({
              storageError: appendStorageNotices(currentState.storageError,
                "Could not keep answers aside in browser storage. Recovery is paused; export your data and try again."),
            });
            // persist catches this before replacing memory; hydration stays blocked.
            throw error;
          }
          keptAsideNotice = `Answers given while storage was unavailable for ${conflictCount} test(s) already saved were kept aside, not merged. The existing Export includes them.`;
        }
        const active = currentState.activeInstrumentId;
        return {
          ...merged,
          sessions,
          results,
          storageError: appendStorageNotices(currentState.storageError, currentKeptAsideNotice()),
          ...(active !== null && !savedIds.has(active) &&
            (currentState.sessions[active] || currentState.results[active]) && {
            activeInstrumentId: active,
            currentItemIndex: currentState.currentItemIndex,
            selectedTier: currentState.selectedTier,
          }),
        };
      },
      // Persist only the durable assessment data — never the transient
      // persistence-health fields (they're recomputed at runtime).
      partialize: (state) => ({
        sessions: state.sessions,
        results: state.results,
        selectedTier: state.selectedTier,
        // Persist in-progress position so a mid-assessment reload resumes in
        // place rather than dropping back to the instrument list (psy P1).
        // The transient health/quota fields (storageError, storageBytes) stay
        // OUT — they are recomputed at runtime.
        activeInstrumentId: state.activeInstrumentId,
        currentItemIndex: state.currentItemIndex,
      }),
      onRehydrateStorage: () => {
        persistedReadSucceeded = false;
        return (state, error) => {
          if (error) {
            persistBlocked = true;
            return;
          }
          if (state && persistedReadSucceeded) {
            // Zustand has now applied the merge, including an empty saved store.
            persistBlocked = false;
            flushKeptAsideUnits();
            // Initial hydration runs before the exported store binding exists.
            queueMicrotask(autoScoreCompleted);
          }
        };
      },
    }
  )
);

/** Accept only the exact UTC timestamp format produced by recovery. */
function keptAsideStem(key: string): string | null {
  const match = UNSAVED_KEY.exec(key);
  if (!match?.[1]) return null;
  const date = new Date(match[1]);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== match[1]) return null;
  return `${UNSAVED_PREFIX}${match[1]}`;
}

function mintKeptAsideKey(storage: Storage | null): string {
  const stem = `${UNSAVED_PREFIX}${new Date().toISOString()}`;
  let key = stem;
  for (let i = 1; Object.hasOwn(keptAsideUnits, key) || storage?.getItem(key) != null; i++) {
    key = `${stem}-${i}`;
  }
  return key;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype;
}

/** Equality of JSON content, independent of object property insertion order. */
function sameUnit(a: unknown, b: unknown): boolean {
  const canonical = (value: unknown) => JSON.stringify(value, (_key, part: unknown) =>
    isPlainObject(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b)))
      : part,
  );
  return canonical(a) === canonical(b);
}

function sanitizeKeptAsideUnits(raw: unknown): Record<string, AssessmentUnits> {
  if (raw === undefined) return {};
  if (!isPlainObject(raw)) throw new Error("Invalid data: keptAsideUnits must be an object");
  const units: Record<string, AssessmentUnits> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    if (!isPlainObject(value) || !isPlainObject(value.sessions) || !isPlainObject(value.results)) {
      throw new Error("Invalid kept-aside unit: sessions and results must be objects");
    }
    const rawSessions = value.sessions;
    const sessions = sanitizeImportedSessions(rawSessions);
    const results = sanitizeImportedResults(value.results, sessions);
    // Sanitizers repair supported metadata and recompute scores, but no unit
    // may silently lose instruments, results, or answers during restoration.
    if (Object.keys(sessions).length !== Object.keys(value.sessions).length ||
        Object.keys(results).length !== Object.keys(value.results).length ||
        Object.entries(sessions).some(([id, session]) => {
          const original = rawSessions[id] as Record<string, unknown>;
          return !Array.isArray(original.responses) || session.responses.length !== original.responses.length;
        })) {
      throw new Error("Invalid kept-aside unit: unsupported sessions, responses, or results");
    }
    units[key] = { sessions, results };
  }
  return units;
}

/** Restore backups without ever writing a file-supplied arbitrary storage key. */
function restoreKeptAsideUnits(units: Record<string, AssessmentUnits>): void {
  let storage: Storage | null = null;
  if (!persistBlocked) {
    try { storage = window.localStorage; } catch { /* Keep the units pending. */ }
  }
  for (const [requested, unit] of Object.entries(units)) {
    let stem = keptAsideStem(requested);
    let key = requested;
    if (!stem) {
      // A remapped hostile key must also remain idempotent on later imports.
      let equivalent = Object.keys(keptAsideUnits).find((k) => sameUnit(keptAsideUnits[k], unit));
      if (!equivalent && storage) {
        try {
          for (let i = 0; i < storage.length; i++) {
            const candidate = storage.key(i);
            if (!candidate || !keptAsideStem(candidate)) continue;
            try {
              const value = storage.getItem(candidate);
              if (value !== null && sameUnit(JSON.parse(value), unit)) {
                equivalent = candidate;
                break;
              }
            } catch { /* An unreadable candidate is never overwritten. */ }
          }
        } catch { storage = null; }
      }
      key = equivalent ?? mintKeptAsideKey(null);
      stem = keptAsideStem(key)!;
    }
    for (let suffix = 1; ; suffix++) {
      let existing: string | null = null;
      if (storage) {
        try { existing = storage.getItem(key); } catch { storage = null; }
      }
      let diskEqual = false;
      if (existing !== null) {
        try { diskEqual = sameUnit(JSON.parse(existing), unit); } catch { /* Occupied corrupt key. */ }
      }
      const cacheConflict = Object.hasOwn(keptAsideUnits, key) && !sameUnit(keptAsideUnits[key], unit);
      if (cacheConflict || (existing !== null && !diskEqual)) {
        key = `${stem}-${suffix}`;
        continue;
      }
      keptAsideUnits[key] = unit;
      if (!diskEqual) pendingKeptAsideKeys.add(key);
      break;
    }
  }
}

/** Retry only backup writes; a collision moves the cached copy before writing. */
function flushKeptAsideUnits(storage?: Storage): void {
  if (persistBlocked || pendingKeptAsideKeys.size === 0) return;
  try { storage ??= window.localStorage; } catch { return; }
  for (const originalKey of [...pendingKeptAsideKeys]) {
    const unit = keptAsideUnits[originalKey]!;
    const stem = keptAsideStem(originalKey);
    // Every queued key was minted or validated by restoreKeptAsideUnits.
    if (!stem) continue;
    let key = originalKey;
    try {
      for (let suffix = 1; ; suffix++) {
        const existing = storage.getItem(key);
        let diskEqual = false;
        if (existing !== null) {
          try { diskEqual = sameUnit(JSON.parse(existing), unit); } catch { /* Occupied corrupt key. */ }
        }
        const cacheConflict = Object.hasOwn(keptAsideUnits, key) && !sameUnit(keptAsideUnits[key], unit);
        if (cacheConflict || (existing !== null && !diskEqual)) {
          key = `${stem}-${suffix}`;
          continue;
        }
        if (key !== originalKey) {
          keptAsideUnits[key] = unit;
          delete keptAsideUnits[originalKey];
          pendingKeptAsideKeys.delete(originalKey);
          pendingKeptAsideKeys.add(key);
        }
        storage.setItem(key, JSON.stringify(unit));
        pendingKeptAsideKeys.delete(key);
        break;
      }
    } catch {
      // The queued copy and memory-only notice survive any read/write failure.
    }
  }
}

/** Verify browser persistence with the operation sequence the app depends on. */
function probeBrowserStorage(): void {
  if (typeof window === "undefined") return;
  const probeKey = `${STORE_KEY}-availability-probe`;
  try {
    const store = window.localStorage;
    store.setItem(probeKey, "ok");
    if (store.getItem(probeKey) !== "ok") {
      throw new Error("browser storage read-back mismatch");
    }
    store.removeItem(probeKey);
    storageUnavailable = false;
  } catch {
    storageUnavailable = true;
    queueMicrotask(() => {
      usePsycheStore.setState((state) => ({
        storageError: appendStorageNotices(state.storageError, currentKeptAsideNotice(), STORAGE_UNAVAILABLE_ERROR),
        storageBytes: 0,
      }));
    });
  }
}

// Probe once after module initialization. Deferring avoids touching the store
// while its exported binding is still being constructed during hydration.
queueMicrotask(probeBrowserStorage);

// ── Import validation ──────────────────────────────────────────

function isFiniteTimestamp(t: unknown): t is number {
  return typeof t === "number" && Number.isFinite(t) && t > 0;
}

/** Validate a response value against the item's declared response format. */
function isValidResponseValue(value: unknown, item: Item): boolean {
  const resp = item.response;
  switch (resp.type) {
    case "likert":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= resp.min &&
        value <= resp.max
      );
    case "binary":
      return value === 0 || value === 1;
    case "numeric":
      return typeof value === "number" && Number.isFinite(value);
    case "text":
      return typeof value === "string" && value.length <= MAX_TEXT_RESPONSE_LENGTH;
    case "multiple-choice":
      return (
        (typeof value === "number" &&
          Number.isInteger(value) &&
          value >= 0 &&
          value < resp.options.length) ||
        (typeof value === "string" && resp.options.includes(value))
      );
    default:
      return false;
  }
}

/**
 * Validate and repair imported sessions. Sessions for unregistered
 * instruments or with a malformed shape are dropped (with a console warning);
 * responses are filtered to those matching a real item with an in-range value.
 * Throws only on payloads that are not even object-shaped (caller pre-checks).
 */
function sanitizeImportedSessions(
  raw: Record<string, unknown>,
): Record<string, InstrumentSession> {
  const out: Record<string, InstrumentSession> = {};
  for (const [id, value] of Object.entries(raw)) {
    const registered = getInstrument(id);
    if (!registered) {
      console.warn(`[Psyche import] Skipping session for unknown instrument "${id}"`);
      continue;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      console.warn(`[Psyche import] Skipping malformed session "${id}" (not an object)`);
      continue;
    }
    const session = value as Record<string, unknown>;
    if (!Array.isArray(session.responses)) {
      console.warn(`[Psyche import] Skipping session "${id}" (responses is not an array)`);
      continue;
    }

    const itemsById = new Map(registered.instrument.items.map((i) => [i.id, i]));
    const responses: ItemResponse[] = [];
    const seen = new Set<string>();
    for (const r of session.responses) {
      if (!r || typeof r !== "object") continue;
      const resp = r as Record<string, unknown>;
      if (typeof resp.itemId !== "string" || seen.has(resp.itemId)) continue;
      const item = itemsById.get(resp.itemId);
      if (!item) continue; // itemId must exist in the registered instrument
      if (!isValidResponseValue(resp.value, item)) continue;
      seen.add(resp.itemId);
      responses.push({
        itemId: resp.itemId,
        value: resp.value as number | string,
        timestamp: isFiniteTimestamp(resp.timestamp) ? resp.timestamp : Date.now(),
      });
    }

    out[id] = {
      instrumentId: id,
      startedAt: isFiniteTimestamp(session.startedAt) ? session.startedAt : Date.now(),
      ...(isFiniteTimestamp(session.completedAt) && { completedAt: session.completedAt }),
      responses,
    };
  }
  return out;
}

/** True when every item of the instrument has a response with a legal value. */
function hasCompleteResponses(instrument: Instrument, session: InstrumentSession): boolean {
  const answered = new Map(session.responses.map((r) => [r.itemId, r]));
  return instrument.items.every((item) => {
    const r = answered.get(item.id);
    return r !== undefined && isValidResponseValue(r.value, item);
  });
}

/**
 * Validate one score of a result-only (adaptive) payload.
 *
 * Returns null to reject — and rejection is fatal for the whole result, not
 * just the score: a payload carrying a scale this battery does not define, or
 * naming a scale twice, is not a payload with one bad row in it. It is a
 * payload that does not describe this instrument.
 */
function sanitizeResultOnlyScore(
  s: unknown,
  ownScales: Set<string>,
  seen: Set<string>,
): ScaleScore | null {
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const score = s as Record<string, unknown>;

  if (typeof score.scaleId !== "string" || score.scaleId.length === 0) return null;
  if (seen.has(score.scaleId)) return null; // one score per scale
  // Provenance is required: a result we cannot recompute has to say where it
  // came from, and the two provenances have different scale-membership rules.
  if (score.source !== "cat" && score.source !== "fixed-form") return null;
  if (score.source === "cat") {
    // CAT-estimated scales must be this instrument's own.
    if (!ownScales.has(score.scaleId)) return null;
  } else if (!ownScales.has(score.scaleId) && !isKnownScaleId(score.scaleId)) {
    // Carried over from the seeding fixed-form instrument — a different scale
    // namespace, but still one the battery defines.
    return null;
  }

  if (typeof score.raw !== "number" || !Number.isFinite(score.raw)) return null;
  if (typeof score.normalized !== "number" || !Number.isFinite(score.normalized)) return null;
  if (
    typeof score.itemCount !== "number" ||
    !Number.isInteger(score.itemCount) ||
    score.itemCount < 0
  ) {
    return null;
  }

  const hasTheta =
    typeof score.theta === "number" && Number.isFinite(score.theta) &&
    typeof score.se === "number" && Number.isFinite(score.se) && score.se > 0;
  // A CAT score without a usable theta/se pair did not come out of the CAT.
  if (score.source === "cat" && !hasTheta) return null;

  const administered =
    typeof score.itemsAdministered === "number" &&
    Number.isInteger(score.itemsAdministered) &&
    score.itemsAdministered >= 0
      ? score.itemsAdministered
      : undefined;

  return {
    scaleId: score.scaleId,
    scaleName:
      typeof score.scaleName === "string" && score.scaleName.length > 0
        ? score.scaleName
        : score.scaleId,
    raw: score.raw,
    normalized: Math.max(0, Math.min(100, score.normalized)),
    itemCount: score.itemCount,
    ...(hasTheta && { theta: score.theta as number, se: score.se as number }),
    ...(administered !== undefined && { itemsAdministered: administered }),
    source: score.source,
  };
}

/**
 * Validate imported results against what the instrument and the imported
 * responses can actually support.
 *
 * The old version checked only that the instrument was registered and that
 * raw/normalized were finite numbers. Nothing tied a score to a scale the
 * instrument has, to a response set, or to anything at all — so a corrupt or
 * crafted backup could mint a plausible IPIP-NEO-300 profile for an
 * instrument nobody answered, and `autoScoreCompleted` would then skip that
 * instrument precisely *because* a result already existed. Those values
 * survive export into the analysis merger, which promotes matching NEO domain
 * scores to high-confidence self-report.
 *
 * So: for a fixed-form instrument we hold the items, and the honest score is
 * the one we compute from the responses — the serialized values are ignored
 * entirely, and a result without a complete response set is dropped. For
 * adaptive instruments there is nothing to recompute from (CAT responses live
 * in the runner, not the session), so the payload must instead prove it
 * describes this instrument: registered scales, each named once, provenance
 * present, and a session behind it.
 */
function sanitizeImportedResults(
  raw: Record<string, unknown>,
  sessions: Record<string, InstrumentSession>,
): Record<string, InstrumentResult> {
  const out: Record<string, InstrumentResult> = {};
  for (const [id, value] of Object.entries(raw)) {
    const registered = getInstrument(id);
    if (!registered) {
      console.warn(`[Psyche import] Skipping result for unknown instrument "${id}"`);
      continue;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      console.warn(`[Psyche import] Skipping malformed result "${id}" (not an object)`);
      continue;
    }
    const result = value as Record<string, unknown>;
    if (!Array.isArray(result.scores)) {
      console.warn(`[Psyche import] Skipping result "${id}" (scores is not an array)`);
      continue;
    }
    const completedAt = isFiniteTimestamp(result.completedAt) ? result.completedAt : Date.now();
    const session = sessions[id];
    const { instrument, score } = registered;

    // ── Fixed-form: recompute, never trust ──────────────────────────
    if (!instrument.adaptive && instrument.items.length > 0) {
      if (!session || !hasCompleteResponses(instrument, session)) {
        console.warn(
          `[Psyche import] Dropping result "${id}" — no complete response set to recompute it from`,
        );
        continue;
      }
      let recomputed: InstrumentResult;
      try {
        recomputed = score(instrument, session);
      } catch {
        console.warn(`[Psyche import] Dropping result "${id}" (scoring threw)`);
        continue;
      }
      if (instrument.scales.length > 0 && recomputed.scores.length === 0) {
        console.warn(`[Psyche import] Dropping result "${id}" (recomputed to nothing)`);
        continue;
      }
      // Recomputed values, imported timestamp.
      out[id] = { instrumentId: id, completedAt, scores: recomputed.scores };
      continue;
    }

    // ── Result-only (adaptive): prove it belongs to this instrument ──
    if (!session) {
      console.warn(`[Psyche import] Dropping result "${id}" — no session backs it`);
      continue;
    }
    const ownScales = new Set(instrument.scales.map((s) => s.id));
    const seen = new Set<string>();
    const scores: ScaleScore[] = [];
    let rejected = false;
    for (const s of result.scores) {
      const clean = sanitizeResultOnlyScore(s, ownScales, seen);
      if (!clean) {
        rejected = true;
        break;
      }
      seen.add(clean.scaleId);
      scores.push(clean);
    }
    if (rejected || scores.length === 0) {
      console.warn(
        `[Psyche import] Dropping result "${id}" — scores do not describe this instrument`,
      );
      continue;
    }

    out[id] = { instrumentId: id, completedAt, scores };
  }
  return out;
}

/** Score any sessions that have all responses but no result yet. */
function autoScoreCompleted(): void {
  const { sessions, results } = usePsycheStore.getState();
  const newResults: Record<string, InstrumentResult> = {};

  for (const [id, session] of Object.entries(sessions)) {
    if (results[id]) continue; // already scored
    const registered = getInstrument(id);
    if (!registered) continue; // instrument not in registry
    const { instrument, score } = registered;

    // Adaptive instruments are scored by the CAT flow; auto-scoring them
    // would mint empty results from their placeholder scorer.
    if (instrument.adaptive || instrument.items.length === 0) continue;

    // Require EXACT coverage: every instrument item must have a response
    // whose itemId matches a real item and whose value is in range.
    // (Counting unique IDs alone lets junk IDs mint empty/corrupt results.)
    const answered = new Map(session.responses.map((r) => [r.itemId, r]));
    const complete = instrument.items.every((item) => {
      const r = answered.get(item.id);
      return r !== undefined && isValidResponseValue(r.value, item);
    });
    if (!complete) continue;

    try {
      const result = score(instrument, session);
      // Reject degenerate results — an instrument with scales should score
      if (instrument.scales.length > 0 && result.scores.length === 0) continue;
      newResults[id] = result;
    } catch {
      // scoring failed — skip
    }
  }

  if (Object.keys(newResults).length > 0) {
    usePsycheStore.setState({
      results: { ...results, ...newResults },
      sessions: Object.fromEntries(
        Object.entries(sessions).map(([id, s]) =>
          newResults[id] ? [id, { ...s, completedAt: s.completedAt ?? Date.now() }] : [id, s]
        )
      ),
    });
  }
}
