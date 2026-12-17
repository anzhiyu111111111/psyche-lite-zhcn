/**
 * psy-9: localStorage quota handling + text-cap-on-write tests.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  usePsycheStore,
  MAX_TEXT_RESPONSE_LENGTH,
  STORE_KEY,
} from "../src/state/store";

// Register the full battery so "open-ended" (text responses) exists.
import "../src/instruments/init";

describe("psy-9: text response cap on write", () => {
  beforeEach(() => {
    localStorage.clear();
    usePsycheStore.setState({
      sessions: {},
      results: {},
      activeInstrumentId: null,
      currentItemIndex: 0,
      storageError: null,
      storageBytes: 0,
    });
  });

  it("truncates over-long text responses when recorded", () => {
    const store = usePsycheStore.getState();
    store.startInstrument("open-ended");
    const huge = "z".repeat(MAX_TEXT_RESPONSE_LENGTH + 5000);
    store.recordResponse({ itemId: "open-1", value: huge, timestamp: Date.now() });

    const session = usePsycheStore.getState().sessions["open-ended"];
    const recorded = session.responses.find((r) => r.itemId === "open-1");
    expect(typeof recorded?.value).toBe("string");
    expect((recorded!.value as string).length).toBe(MAX_TEXT_RESPONSE_LENGTH);
  });

  it("leaves in-bounds text responses unchanged", () => {
    const store = usePsycheStore.getState();
    store.startInstrument("open-ended");
    const text = "A perfectly reasonable answer.";
    store.recordResponse({ itemId: "open-2", value: text, timestamp: Date.now() });

    const session = usePsycheStore.getState().sessions["open-ended"];
    const recorded = session.responses.find((r) => r.itemId === "open-2");
    expect(recorded?.value).toBe(text);
  });
});

describe("bq-7426: failed first read blocks persistence", () => {
  const savedState = {
    sessions: {
      "synthetic-b1": {
        instrumentId: "synthetic-b1",
        startedAt: 1000,
        responses: [{ itemId: "synthetic-b1-1", value: 3, timestamp: 1001 }],
      },
    },
    results: {
      "synthetic-b1": { instrumentId: "synthetic-b1", completedAt: 1002, scores: [] },
    },
    selectedTier: "lite",
    activeInstrumentId: "synthetic-b1",
    currentItemIndex: 1,
  };
  const savedBytes = JSON.stringify({ state: savedState, version: 0 }, null, 2);
  const unavailableMessage =
    "Browser storage is unavailable — progress is temporary. Export your data now to avoid losing it.";

  async function freshStore(
    failure: "getItem" | "accessor" | "none",
    data = new Map<string, string>([[STORE_KEY, savedBytes]]),
  ) {
    vi.resetModules();
    let failFirstRead = failure !== "none";
    const storage = {
      getItem: vi.fn((key: string) => {
        if (failure === "getItem" && key === STORE_KEY && failFirstRead) {
          failFirstRead = false;
          throw new DOMException("synthetic blocked read", "SecurityError");
        }
        return data.get(key) ?? null;
      }),
      setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
      removeItem: vi.fn((key: string) => { data.delete(key); }),
      clear: vi.fn(() => data.clear()),
      key: vi.fn((index: number) => [...data.keys()][index] ?? null),
      get length() { return data.size; },
    };
    const accessor = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      if (failure === "accessor" && failFirstRead) {
        failFirstRead = false;
        throw new DOMException("synthetic blocked access", "SecurityError");
      }
      return storage;
    });
    // Zustand 5 acquires an unused default adapter before our adapter's read.
    accessor.mockReturnValueOnce(storage);
    const { usePsycheStore: store } = await import("../src/state/store");
    // Flush the queued health report and the independent availability probe.
    await Promise.resolve();
    await Promise.resolve();
    return { store, storage, data };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  async function backupPayload() {
    const { registerInstrument } = await import("../src/instruments/registry");
    const { scoreLikert } = await import("../src/scoring/engine");
    registerInstrument({
      id: "synthetic-b1", name: "Synthetic", shortName: "Synthetic", description: "", citation: "",
      itemCount: 1, estimatedMinutes: 1, scales: [{ id: "scale", name: "Scale" }],
      items: [{ id: "synthetic-b1-1", text: "Synthetic", scaleId: "scale",
        response: { type: "likert", min: 1, max: 5, labels: [] } }],
    }, scoreLikert);
    return JSON.stringify({ sessions: {}, results: {}, keptAsideUnits: {
      [`${STORE_KEY}-unsaved-2026-11-29T12:00:00.000Z`]: {
        sessions: savedState.sessions, results: {},
      },
    } });
  }

  it("keeps the outage warning after an ordinary Import while writes are blocked", async () => {
    const { store, storage } = await freshStore("getItem");
    expect(store.getState().storageError).toBe(unavailableMessage);
    store.getState().importData(JSON.stringify({ sessions: {}, results: {} }));
    await Promise.resolve();
    expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
    expect(store.getState().storageError).toBe(unavailableMessage);
  });

  it("keeps both warnings after kept-aside Import while writes are blocked", async () => {
    const { store, storage, data } = await freshStore("getItem");
    const payload = await backupPayload();
    storage.setItem.mockClear();
    store.getState().importData(payload);
    await Promise.resolve();
    expect(store.getState().storageError).toContain(unavailableMessage);
    expect(store.getState().storageError).toMatch(/answers.*kept aside.*memory/i);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(data.get(STORE_KEY)).toBe(savedBytes);
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits).toEqual(JSON.parse(payload).keptAsideUnits);
    store.getState().importData(JSON.stringify({ sessions: {}, results: {} }));
    expect(store.getState().storageError).toContain(unavailableMessage);
    expect(store.getState().storageError).toMatch(/kept aside/i);
  });

  it("keeps the quota warning during ordinary Import until a healthy write succeeds", async () => {
    const { store, storage, data } = await freshStore("none", new Map());
    const write = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation(() => { throw new DOMException("synthetic quota", "QuotaExceededError"); });
    store.getState().setTier("heavy");
    const quotaWarning = store.getState().storageError;
    expect(quotaWarning).toMatch(/storage is full/i);
    const warningsAtWrite: (string | null)[] = [];
    storage.setItem.mockImplementation((key, value) => {
      if (key === STORE_KEY) warningsAtWrite.push(store.getState().storageError);
      write(key, value);
    });
    store.getState().importData(JSON.stringify({ sessions: {}, results: {} }));
    expect(warningsAtWrite[0]).toBe(quotaWarning);
    expect(data.has(STORE_KEY)).toBe(true);
    expect(store.getState().storageError).toBeNull();
  });

  it("keeps the quota warning when ordinary Import loses access to storage", async () => {
    const { store, storage } = await freshStore("none", new Map());
    storage.setItem.mockImplementation(() => { throw new DOMException("synthetic quota", "QuotaExceededError"); });
    store.getState().setTier("heavy");
    const quotaWarning = store.getState().storageError!;
    expect(quotaWarning).toMatch(/storage is full/i);
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("synthetic outage", "SecurityError");
    });
    store.getState().importData(JSON.stringify({ sessions: {}, results: {} }));
    await Promise.resolve();
    expect(store.getState().storageError).toContain(quotaWarning);
    expect(store.getState().storageError).toContain(unavailableMessage);
  });

  it("keeps the kept-aside notice when a later write reports an outage", async () => {
    const { store } = await freshStore("none", new Map());
    store.getState().importData(await backupPayload());
    const notice = store.getState().storageError!;
    expect(notice).toMatch(/kept aside/i);
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("synthetic outage", "SecurityError");
    });
    store.getState().setTier("heavy");
    await Promise.resolve();
    expect(store.getState().storageError).toContain(notice);
    expect(store.getState().storageError).toContain(unavailableMessage);
    store.getState().clearStorageError();
    await Promise.resolve();
    expect(store.getState().storageError).toContain(notice);
    expect(store.getState().storageError).toContain(unavailableMessage);
  });

  it("keeps the outage warning through recovery merge and failed primary writes", async () => {
    const { store, storage, data } = await freshStore("getItem");
    const write = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation((key, value) => {
      if (key === STORE_KEY) throw new DOMException("synthetic quota", "QuotaExceededError");
      write(key, value);
    });
    const warnings: (string | null)[] = [];
    const unsubscribe = store.subscribe((state) => warnings.push(state.storageError));
    try {
      store.getState().clearStorageError();
      await Promise.resolve();
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings.every((warning) => warning?.includes(unavailableMessage))).toBe(true);
      expect(store.getState().storageError).toMatch(/storage is full/i);
      expect(data.get(STORE_KEY)).toBe(savedBytes);
    } finally {
      unsubscribe();
    }
  });

  it.each([
    ["a", "getItem"],
    ["b", "accessor"],
  ] as const)("(%s) preserves saved bytes after failed first %s and ordinary change", async (_, failure) => {
    const { store, storage, data } = await freshStore(failure);
    expect.soft(data.get(STORE_KEY)).toBe(savedBytes);
    expect.soft(store.getState().storageError).toBe(unavailableMessage);

    store.getState().setTier("heavy");
    await Promise.resolve();

    expect.soft(data.get(STORE_KEY)).toBe(savedBytes);
    expect.soft(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
    expect.soft(store.getState().storageError).toBe(unavailableMessage);

    const { store: reloaded } = await freshStore("none", data);
    expect.soft(reloaded.getState()).toMatchObject(savedState);
    reloaded.getState().setTier("heavy");
    expect.soft(JSON.parse(data.get(STORE_KEY)!).state).toEqual({ ...savedState, selectedTier: "heavy" });
  });

  it("(c) keeps the banner and saved bytes after dismissal, another change and removal", async () => {
    const { store, storage, data } = await freshStore("getItem");
    // The probe works, but the persisted read must still fail to keep Dismiss blocked.
    expect(storage.getItem(STORE_KEY)).toBe(data.get(STORE_KEY));
    const read = storage.getItem.getMockImplementation()!;
    storage.getItem.mockImplementation((key) => {
      if (key === STORE_KEY) throw new DOMException("still blocked", "SecurityError");
      return read(key);
    });
    store.getState().clearStorageError();
    await Promise.resolve();
    expect.soft(store.getState().storageError).toBe(unavailableMessage);

    store.getState().setTier("heavy");
    expect.soft(data.get(STORE_KEY)).toBe(savedBytes);
    store.persist.clearStorage();
    expect.soft(storage.removeItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
    expect.soft(data.get(STORE_KEY)).toBe(savedBytes);
    expect.soft(store.getState().storageError).toBe(unavailableMessage);
  });

  it("(d) persists an ordinary first run when the initial read returns null", async () => {
    const { store, storage, data } = await freshStore("none", new Map());
    expect(data.has(STORE_KEY)).toBe(false);
    store.getState().setTier("heavy");

    expect(storage.setItem.mock.calls.some(([key]) => key === STORE_KEY)).toBe(true);
    expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual({
      sessions: {}, results: {}, selectedTier: "heavy", activeInstrumentId: null, currentItemIndex: 0,
    });
    expect(store.getState().storageError).toBeNull();
  });

  it("(e) hydrates the same saved bytes on fresh module loads and resumes writes", async () => {
    const { data } = await freshStore("none");
    expect(data.get(STORE_KEY)).toBe(savedBytes);
    const { store, storage } = await freshStore("none", data);
    expect(store.getState()).toMatchObject(savedState);

    store.getState().setTier("heavy");

    expect(storage.setItem.mock.calls.some(([key]) => key === STORE_KEY)).toBe(true);
    expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual({ ...savedState, selectedTier: "heavy" });
    expect(store.getState().storageError).toBeNull();
  });
});

describe("psy-9: quota-aware storage adapter", () => {
  beforeEach(() => {
    localStorage.clear();
    usePsycheStore.setState({ storageError: null, storageBytes: 0 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("surfaces QuotaExceededError to state instead of silently failing", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      const err = new DOMException("quota", "QuotaExceededError");
      throw err;
    });

    // Any state change triggers persist → setItem → throws. zustand/persist
    // catches the re-thrown error; our adapter has already set storageError.
    usePsycheStore.getState().setTier("heavy");

    expect(spy).toHaveBeenCalled();
    const err = usePsycheStore.getState().storageError;
    expect(err).toBeTruthy();
    expect(err).toMatch(/storage is full/i);
  });

  it("records approximate byte usage and clears error on a successful write", () => {
    // Seed an error, then a healthy write should clear it and set bytes.
    usePsycheStore.setState({ storageError: "stale error" });
    usePsycheStore.getState().setTier("lite");

    const state = usePsycheStore.getState();
    expect(state.storageError).toBeNull();
    expect(state.storageBytes).toBeGreaterThan(0);
    // The persisted blob actually landed in localStorage under STORE_KEY.
    expect(localStorage.getItem(STORE_KEY)).toBeTruthy();
  });

  it("clearStorageError resets the banner", () => {
    usePsycheStore.setState({ storageError: "Browser storage is full." });
    usePsycheStore.getState().clearStorageError();
    expect(usePsycheStore.getState().storageError).toBeNull();
  });

  it("does not persist transient storage-health fields", () => {
    usePsycheStore.getState().setTier("standard");
    const blob = localStorage.getItem(STORE_KEY);
    expect(blob).toBeTruthy();
    const parsed = JSON.parse(blob!);
    // partialize keeps only durable fields in the persisted state.
    expect(parsed.state).toBeDefined();
    expect(parsed.state.storageError).toBeUndefined();
    expect(parsed.state.storageBytes).toBeUndefined();
    expect(parsed.state.selectedTier).toBe("standard");
  });
});

describe("failed hydration recovery", () => {
  const savedState = {
    sessions: {
      synthetic: {
        instrumentId: "synthetic",
        startedAt: 1000,
        responses: [{ itemId: "synthetic-1", value: 3, timestamp: 1001 }],
      },
    },
    results: {
      synthetic: { instrumentId: "synthetic", completedAt: 1002, scores: [] },
    },
    selectedTier: "lite",
    activeInstrumentId: "synthetic",
    currentItemIndex: 1,
  };
  const savedBytes = JSON.stringify({ state: savedState, version: 0 });

  async function freshStore(failure: "getItem" | "accessor" | "none", saved: string | null) {
    vi.resetModules();
    const data = new Map<string, string>(saved === null ? [] : [[STORE_KEY, saved]]);
    let failFirstRead = failure !== "none";
    const storage = {
      getItem: vi.fn((key: string) => {
        if (failure === "getItem" && key === STORE_KEY && failFirstRead) {
          failFirstRead = false;
          throw new DOMException("synthetic blocked read", "SecurityError");
        }
        return data.get(key) ?? null;
      }),
      setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
      removeItem: vi.fn((key: string) => { data.delete(key); }),
      clear: vi.fn(() => data.clear()),
      key: vi.fn((index: number) => [...data.keys()][index] ?? null),
      get length() { return data.size; },
    };
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      if (failure === "accessor" && failFirstRead) {
        throw new DOMException("synthetic blocked access", "SecurityError");
      }
      return storage;
    });
    const { usePsycheStore: store } = await import("../src/state/store");
    failFirstRead = false;
    // Flush both the queued health report and the module's availability probe.
    await Promise.resolve();
    await Promise.resolve();
    return { store, storage, data };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it.each(["getItem", "accessor"] as const)(
    "preserves saved bytes after a failed first %s and an ordinary change",
    async (failure) => {
      const { store, storage, data } = await freshStore(failure, savedBytes);
      store.getState().setTier("heavy");
      await Promise.resolve();

      expect(data.get(STORE_KEY)).toBe(savedBytes);
      expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
      expect(store.getState().storageError).toMatch(/storage.*unavailable/i);
      expect(store.getState().storageBytes).toBe(0);
    },
  );

  it.each(["getItem", "accessor"] as const)(
    "rehydrates saved sessions and results before resuming writes after failed %s",
    async (failure) => {
      const { store, data } = await freshStore(failure, savedBytes);
      store.getState().setTier("heavy");
      store.getState().clearStorageError();
      await Promise.resolve();

      expect(store.getState().sessions).toEqual(savedState.sessions);
      expect(store.getState().results).toEqual(savedState.results);
      expect(store.getState().selectedTier).toBe("lite");
      expect(store.getState().activeInstrumentId).toBe("synthetic");
      expect(store.getState().currentItemIndex).toBe(1);
      expect(store.getState().storageError).toBeNull();
      store.getState().setTier("standard");
      const persisted = JSON.parse(data.get(STORE_KEY)!);
      expect(persisted.state).toEqual({ ...savedState, selectedTier: "standard" });
    },
  );

  it("persists normally when nothing is saved and the initial read succeeds", async () => {
    const { store, storage, data } = await freshStore("none", null);
    store.getState().setTier("heavy");

    expect(storage.setItem.mock.calls.some(([key]) => key === STORE_KEY)).toBe(true);
    expect(JSON.parse(data.get(STORE_KEY)!).state.selectedTier).toBe("heavy");
    expect(store.getState().storageError).toBeNull();
  });

  describe("outage assessment merge", () => {
    it.each(["present", "empty"] as const)(
      "preserves saved and new in-memory assessments when saved sessions are %s",
      async (saved) => {
        const disk = saved === "present" ? savedState : { ...savedState, sessions: {}, results: {} };
        const bytes = JSON.stringify({ state: disk, version: 0 });
        const { store, storage, data } = await freshStore("getItem", bytes);
        store.getState().startInstrument("outage-completed");
        store.getState().recordResponse({ itemId: "completed-1", value: 2, timestamp: 2001 });
        store.getState().completeInstrument({ instrumentId: "outage-completed", completedAt: 2002, scores: [] });
        store.getState().startInstrument("outage-new");
        store.getState().recordResponse({ itemId: "new-1", value: 4, timestamp: 3001 });
        store.getState().advanceItem();
        store.getState().setTier("heavy");
        const memory = store.getState();
        const expected = {
          ...disk,
          sessions: { ...disk.sessions, ...memory.sessions },
          results: { ...disk.results, ...memory.results },
          activeInstrumentId: "outage-new",
          currentItemIndex: 1,
          selectedTier: "heavy",
        };
        expect(data.get(STORE_KEY)).toBe(bytes);
        expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
        const writes: unknown[] = [];
        const workingWrite = storage.setItem.getMockImplementation()!;
        storage.setItem.mockImplementation((key, value) => {
          if (key === STORE_KEY) writes.push(JSON.parse(value).state);
          workingWrite(key, value);
        });

        store.getState().clearStorageError();
        await Promise.resolve();

        expect(store.getState().sessions).toEqual(expected.sessions);
        expect(store.getState().results).toEqual(expected.results);
        expect(store.getState()).toMatchObject(expected);
        expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual(expected);
        expect(writes.length).toBeGreaterThan(0);
        for (const state of writes) expect(state).toEqual(expected);
        expect(store.getState().storageError).toBeNull();
      },
    );

    it("hydrates exactly the saved state on a normal page load", async () => {
      const { store, data } = await freshStore("none", savedBytes);
      expect(store.getState()).toMatchObject(savedState);
      store.getState().setTier("lite");
      expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual(savedState);
    });
  });

  it("recovers an actual null read after an outage without losing memory", async () => {
    const { store, storage, data } = await freshStore("getItem", savedBytes);
    data.clear();
    store.getState().startInstrument("outage-only");
    store.getState().recordResponse({ itemId: "only-1", value: 4, timestamp: 5000 });
    const sessions = store.getState().sessions;
    expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
    store.getState().clearStorageError();
    expect(store.getState().sessions).toEqual(sessions);
    expect(JSON.parse(data.get(STORE_KEY)!).state.sessions).toEqual(sessions);
    expect(store.getState().storageError).toBeNull();
  });

  describe("saved instrument units", () => {
    const pending = {
      ...savedState,
      results: {},
      sessions: {
        synthetic: {
          ...savedState.sessions.synthetic,
          responses: [
            ...savedState.sessions.synthetic.responses,
            { itemId: "synthetic-2", value: 2, timestamp: 1002 },
          ],
        },
      },
    };
    const bytes = (state: unknown) => JSON.stringify({ state, version: 0 });
    const keptAside = (data: Map<string, string>) =>
      [...data].filter(([key]) => key.startsWith(`${STORE_KEY}-unsaved-`));

    it("preserves saved in-progress answers and exports the conflicting outage unit", async () => {
      const { store, storage, data } = await freshStore("getItem", bytes(pending));
      store.getState().startInstrument("synthetic");
      store.getState().recordResponse({ itemId: "synthetic-1", value: 5, timestamp: 5000 });
      store.getState().advanceItem();
      store.getState().setTier("heavy");
      const memorySession = store.getState().sessions.synthetic;
      store.getState().clearStorageError();
      await Promise.resolve();

      expect(store.getState().sessions).toEqual(pending.sessions);
      expect(store.getState().results).toEqual({});
      expect(store.getState()).toMatchObject({
        activeInstrumentId: pending.activeInstrumentId,
        currentItemIndex: pending.currentItemIndex,
        selectedTier: pending.selectedTier,
      });
      expect(keptAside(data)).toHaveLength(1);
      const [key, value] = keptAside(data)[0];
      const unit = { sessions: { synthetic: memorySession }, results: {} };
      expect(JSON.parse(value)).toEqual(unit);
      expect(JSON.parse(store.getState().exportData()).keptAsideUnits[key]).toEqual(unit);
      expect(store.getState().storageError).toMatch(/answers.*unavailable.*1 test\(s\).*already saved.*kept aside.*not merged.*export.*includes/i);
      const backupWrite = storage.setItem.mock.calls.findIndex(([k]) => k === key);
      const primaryWrite = storage.setItem.mock.calls.findIndex(([k]) => k === STORE_KEY);
      expect(backupWrite).toBeGreaterThanOrEqual(0);
      expect(primaryWrite).toBeGreaterThan(backupWrite);
      expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual(pending);
      // The notice survives later writes; the backup survives a normal reload.
      store.getState().setTier("standard");
      expect(store.getState().storageError).toMatch(/kept aside/i);
      const workingRead = storage.getItem.getMockImplementation()!;
      storage.getItem.mockImplementation(() => { throw new DOMException("blocked again", "SecurityError"); });
      expect(JSON.parse(store.getState().exportData()).keptAsideUnits[key]).toEqual(unit);
      storage.getItem.mockImplementation(workingRead);
      const snapshot = new Map(data);
      const { store: reloaded, data: reloadedData } = await freshStore("none", data.get(STORE_KEY)!);
      for (const [k, v] of snapshot) reloadedData.set(k, v);
      expect(JSON.parse(reloaded.getState().exportData()).keptAsideUnits[key]).toEqual(unit);
    });

    it("preserves a completed saved pair after an outage retake and Save & Exit", async () => {
      // A real fixed-form score makes stale provenance observable, not just a timestamp.
      const completed = {
        ...savedState,
        sessions: { synthetic: { ...pending.sessions.synthetic, completedAt: 1100 } },
        results: { synthetic: {
          instrumentId: "synthetic", completedAt: 1100,
          scores: [{ scaleId: "scale", scaleName: "Scale", raw: 2.5, normalized: 37.5, itemCount: 2 }],
        } },
      };
      const { store, data } = await freshStore("getItem", bytes(completed));
      const { registerInstrument } = await import("../src/instruments/registry");
      const { scoreLikert } = await import("../src/scoring/engine");
      const instrument = {
        id: "synthetic", name: "Synthetic", shortName: "Synthetic", description: "", citation: "",
        itemCount: 2, estimatedMinutes: 1, scales: [{ id: "scale", name: "Scale" }],
        items: ["synthetic-1", "synthetic-2"].map((id) => ({
          id, text: "Synthetic", scaleId: "scale",
          response: { type: "likert" as const, min: 1, max: 5, labels: [] },
        })),
      };
      registerInstrument(instrument, scoreLikert);
      expect(scoreLikert(instrument, completed.sessions.synthetic).scores).toEqual(completed.results.synthetic.scores);
      store.getState().startInstrument("synthetic");
      store.getState().recordResponse({ itemId: "synthetic-1", value: 5, timestamp: 5000 });
      // Save & Exit uses this action; the in-memory retake has no result.
      store.getState().setActiveInstrument(null);
      const memorySession = store.getState().sessions.synthetic;
      store.getState().clearStorageError();
      await Promise.resolve();

      expect(store.getState().sessions).toEqual(completed.sessions);
      expect(store.getState().results).toEqual(completed.results);
      expect(store.getState().results.synthetic.scores).toEqual(
        scoreLikert(instrument, store.getState().sessions.synthetic).scores,
      );
      expect(JSON.parse(data.get(STORE_KEY)!).state).toEqual(completed);
      const [key, value] = keptAside(data)[0];
      expect(JSON.parse(value)).toEqual({ sessions: { synthetic: memorySession }, results: {} });
      expect(JSON.parse(store.getState().exportData()).keptAsideUnits[key]).toEqual(JSON.parse(value));
      expect(store.getState().storageError).toMatch(/kept aside/i);
    });

    it("keeps saved bytes, memory and the write block when the kept-aside write fails", async () => {
      const original = bytes(pending);
      const { store, storage, data } = await freshStore("getItem", original);
      store.getState().startInstrument("synthetic");
      store.getState().recordResponse({ itemId: "synthetic-1", value: 5, timestamp: 5000 });
      const memory = store.getState();
      const workingWrite = storage.setItem.getMockImplementation()!;
      storage.setItem.mockImplementation((key, value) => {
        if (key.startsWith(`${STORE_KEY}-unsaved-`)) throw new DOMException("quota", "QuotaExceededError");
        workingWrite(key, value);
      });
      store.getState().clearStorageError();
      await Promise.resolve();

      expect(store.getState().sessions).toBe(memory.sessions);
      expect(store.getState().results).toBe(memory.results);
      expect(store.getState().activeInstrumentId).toBe(memory.activeInstrumentId);
      expect(store.getState().storageError).toMatch(/could not.*kept.aside|could not.*keep.*aside/i);
      store.getState().setTier("heavy");
      expect(data.get(STORE_KEY)).toBe(original);
      expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
      expect(keptAside(data)).toHaveLength(0);
      // A later retry can recover, after actually securing the conflicting unit.
      storage.setItem.mockImplementation(workingWrite);
      store.getState().clearStorageError();
      expect(store.getState().sessions).toEqual(pending.sessions);
      expect(keptAside(data)).toHaveLength(1);
    });

    it.each(["session", "result"] as const)("treats a saved %s alone as a whole saved unit", async (kind) => {
      const disk = {
        ...savedState,
        sessions: kind === "session" ? savedState.sessions : {},
        results: kind === "result" ? savedState.results : {},
      };
      const { store, data } = await freshStore("getItem", bytes(disk));
      store.getState().startInstrument("synthetic");
      store.getState().recordResponse({ itemId: "synthetic-1", value: 5, timestamp: 5000 });
      store.getState().completeInstrument({ instrumentId: "synthetic", completedAt: 6000, scores: [] });
      const memory = store.getState();
      store.getState().clearStorageError();
      expect(store.getState().sessions).toEqual(disk.sessions);
      expect(store.getState().results).toEqual(disk.results);
      expect(JSON.parse(keptAside(data)[0][1])).toEqual({ sessions: memory.sessions, results: memory.results });
    });

    it("counts and keeps every conflicting unit, including a memory result alone", async () => {
      const disk = {
        ...pending,
        results: { second: { instrumentId: "second", completedAt: 1002, scores: [] } },
      };
      const { store, data } = await freshStore("getItem", bytes(disk));
      store.getState().startInstrument("synthetic");
      const results = { second: { instrumentId: "second", completedAt: 5000, scores: [] } };
      store.setState({ results });
      const sessions = store.getState().sessions;
      store.getState().clearStorageError();
      expect(store.getState().sessions).toEqual(disk.sessions);
      expect(store.getState().results).toEqual(disk.results);
      expect(JSON.parse(keptAside(data)[0][1])).toEqual({ sessions, results });
      expect(store.getState().storageError).toMatch(/2 test\(s\)/);
    });

    it("never overwrites an earlier kept-aside key with the same UTC stamp", async () => {
      const { store, data } = await freshStore("getItem", bytes(pending));
      const stamp = "2026-11-29T12:00:00.000Z";
      vi.spyOn(Date.prototype, "toISOString").mockReturnValue(stamp);
      const key = `${STORE_KEY}-unsaved-${stamp}`;
      const earlier = JSON.stringify({ sessions: {}, results: { earlier: { instrumentId: "earlier", completedAt: 900, scores: [] } } });
      data.set(key, earlier);
      store.getState().startInstrument("synthetic");
      const session = store.getState().sessions.synthetic;
      store.getState().clearStorageError();
      expect(data.get(key)).toBe(earlier);
      expect(keptAside(data)).toHaveLength(2);
      const exported = JSON.parse(store.getState().exportData()).keptAsideUnits;
      expect(exported[key]).toEqual(JSON.parse(earlier));
      expect(exported[`${key}-1`]).toEqual({ sessions: { synthetic: session }, results: {} });
    });

    it("adds and scores a complete non-conflicting memory unit without a result", async () => {
      const { store, data } = await freshStore("getItem", savedBytes);
      const { registerInstrument } = await import("../src/instruments/registry");
      const { scoreBinary } = await import("../src/scoring/engine");
      const instrument = {
        id: "outage-score", name: "Synthetic", shortName: "Synthetic", description: "", citation: "",
        itemCount: 1, estimatedMinutes: 1, scales: [{ id: "scale", name: "Scale" }],
        items: [{ id: "score-1", text: "Synthetic", scaleId: "scale", response: { type: "binary" as const, labels: ["No", "Yes"] as [string, string] } }],
      };
      registerInstrument(instrument, scoreBinary);
      store.getState().startInstrument(instrument.id);
      store.getState().recordResponse({ itemId: "score-1", value: 1, timestamp: 5000 });
      store.getState().advanceItem();
      store.getState().setTier("heavy");
      const memory = store.getState().sessions[instrument.id];
      store.getState().clearStorageError();
      const state = store.getState();
      expect(state.sessions.synthetic).toEqual(savedState.sessions.synthetic);
      expect(state.results.synthetic).toEqual(savedState.results.synthetic);
      expect(state.sessions[instrument.id].responses).toEqual(memory.responses);
      expect(state.sessions[instrument.id].completedAt).toBeGreaterThan(0);
      expect(state.results[instrument.id].scores).toEqual(scoreBinary(instrument, memory).scores);
      expect(state).toMatchObject({ activeInstrumentId: instrument.id, currentItemIndex: 1, selectedTier: "heavy" });
      expect(JSON.parse(data.get(STORE_KEY)!).state.sessions).toEqual(state.sessions);
      expect(keptAside(data)).toHaveLength(0);
      expect(state.storageError).toBeNull();
    });
  });

  it("keeps writes blocked when the probe succeeds but rehydration still fails", async () => {
    const { store, storage, data } = await freshStore("getItem", savedBytes);
    const workingRead = storage.getItem.getMockImplementation()!;
    storage.getItem.mockImplementation((key) => {
      if (key === STORE_KEY) throw new DOMException("still blocked", "SecurityError");
      return workingRead(key);
    });
    store.getState().clearStorageError();
    store.getState().setTier("heavy");
    await Promise.resolve();

    expect(data.get(STORE_KEY)).toBe(savedBytes);
    expect(storage.setItem.mock.calls.filter(([key]) => key === STORE_KEY)).toHaveLength(0);
    expect(store.getState().storageError).toMatch(/storage.*unavailable/i);
    storage.getItem.mockImplementation(workingRead);
    store.getState().clearStorageError();
    await Promise.resolve();
    expect(store.getState().sessions).toEqual(savedState.sessions);
    expect(store.getState().results).toEqual(savedState.results);
  });
});

describe("kept-aside import", () => {
  const backupKey = `${STORE_KEY}-unsaved-2026-11-29T12:00:00.000Z`;
  const session = (value = 5) => ({
    instrumentId: "import-synthetic", startedAt: 1000, completedAt: 2000,
    responses: [1, 2].map((n) => ({ itemId: `import-${n}`, value, timestamp: 1000 + n })),
  });
  const unit = () => ({ sessions: { "import-synthetic": session() }, results: {} });
  const payload = (keptAsideUnits: unknown) => JSON.stringify({
    sessions: {}, results: {}, selectedTier: "lite", keptAsideUnits,
  });
  const backups = (data: Map<string, string>) =>
    [...data].filter(([key]) => key.startsWith(`${STORE_KEY}-unsaved-`));

  async function fresh(data = new Map<string, string>(), failRead = false) {
    vi.restoreAllMocks();
    vi.resetModules();
    const storage = {
      getItem: vi.fn((key: string) => {
        if (key === STORE_KEY && failRead) {
          failRead = false;
          throw new DOMException("synthetic outage", "SecurityError");
        }
        return data.get(key) ?? null;
      }),
      setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
      removeItem: vi.fn((key: string) => { data.delete(key); }),
      clear: vi.fn(() => data.clear()),
      key: vi.fn((index: number) => [...data.keys()][index] ?? null),
      get length() { return data.size; },
    };
    vi.spyOn(window, "localStorage", "get").mockReturnValue(storage);
    const { usePsycheStore: store } = await import("../src/state/store");
    const { registerInstrument } = await import("../src/instruments/registry");
    const { scoreLikert } = await import("../src/scoring/engine");
    const instrument = {
      id: "import-synthetic", name: "Synthetic", shortName: "Synthetic", description: "", citation: "",
      itemCount: 2, estimatedMinutes: 1, scales: [{ id: "scale", name: "Scale" }],
      items: [1, 2].map((n) => ({
        id: `import-${n}`, text: "Synthetic", scaleId: "scale",
        response: { type: "likert" as const, min: 1, max: 5, labels: [] },
      })),
    };
    registerInstrument(instrument, scoreLikert);
    await Promise.resolve();
    await Promise.resolve();
    return { store, storage, data, score: (s: ReturnType<typeof session>) => scoreLikert(instrument, s) };
  }

  afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); });

  it.each([false, true])("Round 3: flushes blocked imports on Dismiss and survives reload (saved=%s)", async (hasSaved) => {
    const data = new Map<string, string>();
    if (hasSaved) data.set(STORE_KEY, JSON.stringify({ version: 0, state: {
      sessions: {}, results: {}, selectedTier: "standard", activeInstrumentId: null, currentItemIndex: 0,
    } }));
    const { store, storage } = await fresh(data, true);
    storage.setItem.mockClear();
    store.getState().importData(payload({ [backupKey]: unit() }));
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
    store.getState().clearStorageError();
    expect(data.has(backupKey)).toBe(true);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(unit());
    expect(store.getState().storageError).toMatch(/kept aside/i);
    expect(store.getState().storageError).not.toMatch(/only.*memory|in memory/i);
    const { store: reloaded } = await fresh(data);
    expect(JSON.parse(reloaded.getState().exportData()).keptAsideUnits[backupKey]).toEqual(unit());
  });

  it("Round 3: retries failed backup writes after primary writes and keeps the memory warning until saved", async () => {
    const { store, storage, data } = await fresh();
    let failBackup = true;
    const write = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation((key, value) => {
      if (key.startsWith(`${STORE_KEY}-unsaved-`) && failBackup) throw new DOMException("synthetic quota", "QuotaExceededError");
      write(key, value);
    });
    store.getState().importData(payload({ [backupKey]: unit() }));
    store.getState().setTier("heavy");
    expect(data.has(STORE_KEY)).toBe(true);
    expect(data.has(backupKey)).toBe(false);
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
    failBackup = false;
    store.getState().setTier("lite");
    expect(data.has(backupKey)).toBe(true);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(unit());
    expect(store.getState().storageError).toMatch(/kept aside/i);
    expect(store.getState().storageError).not.toMatch(/only.*memory|in memory/i);
  });

  it("Round 3: a successful later Import cannot hide another unit still held in memory", async () => {
    const { store, storage, data } = await fresh();
    const write = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation((key, value) => {
      if (key === backupKey) throw new DOMException("synthetic quota", "QuotaExceededError");
      write(key, value);
    });
    store.getState().importData(payload({ [backupKey]: unit() }));
    store.getState().importData(payload({ [`${backupKey}-1`]: {
      sessions: { "import-synthetic": session(2) }, results: {},
    } }));
    expect(data.has(`${backupKey}-1`)).toBe(true);
    expect(data.has(backupKey)).toBe(false);
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
  });

  it("Round 3: Dismiss keeps the memory warning while backups still fail and retries when they recover", async () => {
    const { store, storage, data } = await fresh();
    const write = storage.setItem.getMockImplementation()!;
    let failBackup = true;
    storage.setItem.mockImplementation((key, value) => {
      if (key.startsWith(`${STORE_KEY}-unsaved-`) && failBackup) throw new DOMException("synthetic quota", "QuotaExceededError");
      write(key, value);
    });
    store.getState().importData(payload({ [backupKey]: unit() }));
    store.getState().clearStorageError();
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
    expect(data.has(backupKey)).toBe(false);
    failBackup = false;
    store.getState().clearStorageError();
    expect(data.has(backupKey)).toBe(true);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(unit());
  });

  it("Round 3: every Import retries pending backups even while primary writes fail", async () => {
    const { store, storage, data } = await fresh();
    const write = storage.setItem.getMockImplementation()!;
    let failBackup = true;
    storage.setItem.mockImplementation((key, value) => {
      if (key === STORE_KEY || failBackup) throw new DOMException("synthetic quota", "QuotaExceededError");
      write(key, value);
    });
    store.getState().importData(payload({ [backupKey]: unit() }));
    failBackup = false;
    store.getState().importData(JSON.stringify({ sessions: {}, results: {} }));
    expect(data.has(backupKey)).toBe(true);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(unit());
    expect(data.has(STORE_KEY)).toBe(false);
  });

  it.each([false, true])("Round 3: Export carries cache and disk collisions and round-trips every copy (recovered=%s)", async (recover) => {
    const diskUnit = { sessions: { "import-synthetic": session(2) }, results: {} };
    const occupiedSuffix = { sessions: { "import-synthetic": session(1) }, results: {} };
    const cachedSuffix = { sessions: { "import-synthetic": session(4) }, results: {} };
    const data = new Map([
      [backupKey, JSON.stringify(diskUnit)], [`${backupKey}-1`, JSON.stringify(occupiedSuffix)],
    ]);
    const { store } = await fresh(data, true);
    store.getState().importData(payload({ [backupKey]: unit(), [`${backupKey}-2`]: cachedSuffix }));
    if (recover) store.getState().clearStorageError();
    const exported = store.getState().exportData();
    const copies = JSON.parse(exported).keptAsideUnits;
    expect(copies[backupKey]).toEqual(diskUnit);
    expect(copies[`${backupKey}-1`]).toEqual(occupiedSuffix);
    expect(Object.keys(copies)).toHaveLength(4);
    for (const value of [unit(), diskUnit, occupiedSuffix, cachedSuffix]) {
      expect(Object.values(copies)).toContainEqual(value);
    }
    const { store: restored, data: restoredData } = await fresh();
    restored.getState().importData(exported);
    expect(backups(restoredData)).toHaveLength(4);
    expect(JSON.parse(restored.getState().exportData()).keptAsideUnits).toEqual(copies);
  });

  it("Round 3: post-merge flush remaps collisions in cache and writes only safe backup keys", async () => {
    const diskUnit = { sessions: { "import-synthetic": session(2) }, results: {} };
    const data = new Map([[backupKey, JSON.stringify(diskUnit)]]);
    const { store, storage } = await fresh(data, true);
    store.getState().importData(payload({ [backupKey]: unit(), [STORE_KEY]: {
      sessions: { "import-synthetic": session(3) }, results: {},
    } }));
    storage.setItem.mockClear();
    await store.persist.rehydrate();
    await Promise.resolve();
    const writes = storage.setItem.mock.calls;
    expect(writes).toHaveLength(2);
    expect(writes.every(([key]) => /^psyche-store-unsaved-\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z(?:-\d+)?$/.test(key))).toBe(true);
    expect(data.has(STORE_KEY)).toBe(false);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(diskUnit);
    expect(JSON.parse(data.get(`${backupKey}-1`)!)).toEqual(unit());
    storage.getItem.mockImplementation(() => { throw new DOMException("synthetic outage", "SecurityError"); });
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits[`${backupKey}-1`]).toEqual(unit());
  });

  it("round-trips recovery Export through cleared storage and Import", async () => {
    const savedSession = session(2);
    const data = new Map([[STORE_KEY, JSON.stringify({ version: 0, state: {
      sessions: { "import-synthetic": savedSession }, results: {}, selectedTier: "standard",
      activeInstrumentId: null, currentItemIndex: 0,
    } })]]);
    const { store, storage, score } = await fresh(data, true);
    store.getState().startInstrument("import-synthetic");
    for (const response of session().responses) store.getState().recordResponse(response);
    store.getState().completeInstrument(score(session()));
    store.getState().clearStorageError();
    expect(store.getState().storageError).toMatch(/kept aside/i);
    const exported = store.getState().exportData();
    const original = JSON.parse(exported);
    expect(Object.keys(original.keptAsideUnits)).toHaveLength(1);
    storage.clear();
    const { store: restored, data: restoredData } = await fresh(data);
    expect(restored.getState().sessions).toEqual({});
    expect(restoredData.size).toBe(0);
    expect(() => restored.getState().importData(exported)).not.toThrow();
    for (const [key, value] of Object.entries(original.keptAsideUnits)) {
      expect(restoredData.has(key)).toBe(true);
      expect(JSON.parse(restoredData.get(key)!)).toEqual(value);
    }
    expect(restored.getState().sessions).toEqual(original.sessions);
    expect(restored.getState().results).toEqual(original.results);
    expect(restored.getState().sessions["import-synthetic"].responses).toEqual(savedSession.responses);
    expect(restored.getState().storageError).toMatch(/answers.*kept aside/i);
    expect(JSON.parse(restored.getState().exportData()).keptAsideUnits).toEqual(original.keptAsideUnits);
  });

  it("keeps older exports without keptAsideUnits working", async () => {
    const { store } = await fresh();
    store.getState().importData(JSON.stringify({ ...unit(), selectedTier: "heavy" }));
    expect(store.getState().sessions["import-synthetic"].responses).toEqual(session().responses);
    expect(store.getState().selectedTier).toBe("heavy");
    expect(store.getState().storageError).toBeNull();
  });

  it.each([
    null, [], { bad: null }, { bad: { sessions: [], results: {} } },
    { bad: { sessions: {}, results: [] } },
    { bad: { sessions: { unknown: session() }, results: {} } },
    { bad: { sessions: { "import-synthetic": { ...session(), responses: [{ itemId: "junk", value: 5 }] } }, results: {} } },
    { bad: { sessions: {}, results: { "import-synthetic": { scores: [] } } } },
  ])("rejects invalid units atomically (%#)", async (invalid) => {
    const { store, storage, data } = await fresh();
    store.getState().setTier("heavy");
    const before = store.getState();
    const disk = [...data];
    storage.setItem.mockClear();
    expect(() => store.getState().importData(payload(invalid === null || Array.isArray(invalid) ? invalid : { [backupKey]: unit(), ...invalid }))).toThrow();
    expect(store.getState()).toBe(before);
    expect([...data]).toEqual(disk);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits).toEqual({});
  });

  it.each([STORE_KEY, "other-key", `${STORE_KEY}-unsaved-not-a-date`, `${STORE_KEY}-unsaved-2026-02-30T00:00:00.000Z`])(
    "remints hostile or malformed key %s without writing it", async (key) => {
      const { store, storage, data } = await fresh();
      store.getState().importData(payload({ [key]: unit() }));
      const entries = backups(data);
      expect(entries).toHaveLength(1);
      expect(entries[0][0]).toMatch(/^psyche-store-unsaved-\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z(?:-\d+)?$/);
      expect(JSON.parse(entries[0][1])).toEqual(unit());
      expect(storage.setItem.mock.calls.filter(([k, value]) => k === key && value === JSON.stringify(unit()))).toHaveLength(0);
      store.getState().importData(payload({ [key]: unit() }));
      expect(backups(data)).toHaveLength(1);
    },
  );

  it("re-imports equal content without duplicating a key regardless of property order", async () => {
    const { store, data } = await fresh();
    const file = payload({ [backupKey]: unit() });
    store.getState().importData(file);
    data.set(backupKey, JSON.stringify({ results: {}, sessions: unit().sessions }));
    store.getState().importData(file);
    expect(backups(data)).toHaveLength(1);
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits[backupKey]).toEqual(unit());
  });

  it("preserves different content and reuses the fresh suffix on re-import", async () => {
    const { store, data } = await fresh();
    const earlier = { sessions: { "import-synthetic": session(2) }, results: {} };
    data.set(backupKey, JSON.stringify(earlier));
    const file = payload({ [backupKey]: unit() });
    store.getState().importData(file);
    store.getState().importData(file);
    expect(JSON.parse(data.get(backupKey)!)).toEqual(earlier);
    expect(JSON.parse(data.get(`${backupKey}-1`)!)).toEqual(unit());
    expect(backups(data)).toHaveLength(2);
  });

  it("validates kept-aside results against their own sessions, never the main payload", async () => {
    const { store, data, score } = await fresh();
    const before = store.getState();
    const file = JSON.stringify({
      ...unit(), keptAsideUnits: { [backupKey]: {
        sessions: {}, results: { "import-synthetic": score(session()) },
      } },
    });
    expect(() => store.getState().importData(file)).toThrow(/Invalid kept-aside/);
    expect(store.getState()).toBe(before);
    expect(data.size).toBe(0);
  });

  it("remains idempotent across fresh module loads and caches existing disk units", async () => {
    const { store, data } = await fresh();
    const file = payload({ [STORE_KEY]: unit() });
    store.getState().importData(file);
    const original = backups(data);
    const { store: reloaded, storage } = await fresh(data);
    reloaded.getState().importData(file);
    expect(backups(data)).toEqual(original);
    storage.getItem.mockImplementation(() => { throw new DOMException("outage", "SecurityError"); });
    expect(Object.values(JSON.parse(reloaded.getState().exportData()).keptAsideUnits)).toEqual([unit()]);
  });

  it("caches units and restores main data when storage writes fail", async () => {
    const { store, storage } = await fresh();
    storage.setItem.mockImplementation(() => { throw new DOMException("quota", "QuotaExceededError"); });
    store.getState().importData(JSON.stringify({ ...unit(), keptAsideUnits: { [backupKey]: unit() } }));
    expect(store.getState().sessions["import-synthetic"].responses).toEqual(session().responses);
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits[backupKey]).toEqual(unit());
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
  });

  it("caches units without writing backups while persistence is blocked", async () => {
    const { store, storage, data } = await fresh(new Map(), true);
    storage.setItem.mockClear();
    store.getState().importData(payload({ [backupKey]: unit() }));
    expect(backups(data)).toHaveLength(0);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits[backupKey]).toEqual(unit());
    expect(store.getState().storageError).toMatch(/kept aside.*memory.*export/i);
  });

  it("exports later entries when reading one backup throws", async () => {
    const { store, storage, data } = await fresh();
    data.set(backupKey, JSON.stringify(unit()));
    data.set(`${backupKey}-1`, JSON.stringify(unit()));
    const read = storage.getItem.getMockImplementation()!;
    storage.getItem.mockImplementation((key) => {
      if (key === backupKey) throw new DOMException("synthetic read error", "SecurityError");
      return read(key);
    });
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits).toEqual({ [`${backupKey}-1`]: unit() });
  });

  it("exports good entries on both sides of an unparsable backup", async () => {
    const { store, data } = await fresh();
    data.set(backupKey, JSON.stringify(unit()));
    data.set(`${backupKey}-1`, "{broken synthetic data");
    data.set(`${backupKey}-2`, JSON.stringify(unit()));
    expect(JSON.parse(store.getState().exportData()).keptAsideUnits).toEqual({
      [backupKey]: unit(), [`${backupKey}-2`]: unit(),
    });
  });
});
