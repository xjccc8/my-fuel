import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalData } from "../src/backup";
import { createVehicle, expensesToCsv, vehiclesToCsv } from "../src/core";
import { loadDatabaseSnapshot, saveDatabase } from "../src/storage";

vi.mock("../src/storage", () => ({
  loadDatabaseSnapshot: vi.fn(),
  saveDatabase: vi.fn(),
}));

const emptyData: LocalData = { vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };

describe("application startup and persistence", () => {
  let markup: string;
  let renderCount: number;
  let recordImportHandler: (() => void) | undefined;
  let backupImportHandler: (() => void) | undefined;
  let vehicleCsvImportHandler: (() => void) | undefined;
  let importInput: {
    files: { text: () => Promise<string> }[] | null;
    onchange: (() => Promise<void>) | null;
    click: () => void;
  } | undefined;
  let alertMessage: string | undefined;
  let root: HTMLDivElement;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    markup = "";
    renderCount = 0;
    recordImportHandler = undefined;
    backupImportHandler = undefined;
    vehicleCsvImportHandler = undefined;
    importInput = undefined;
    alertMessage = undefined;

    root = {
      set innerHTML(value: string) {
        markup = value;
        renderCount += 1;
      },
      get innerHTML() {
        return markup;
      },
      querySelectorAll: (selector: string) => {
        if (selector === "[data-action=import-records]") return [{
          dataset: { recordType: "expenses" },
          addEventListener: (_type: string, handler: () => void) => { recordImportHandler = handler; },
        }];
        if (selector === "[data-action=import]") return [
          {
            dataset: { format: "json" },
            addEventListener: (_type: string, handler: () => void) => { backupImportHandler = handler; },
          },
          {
            dataset: { format: "csv" },
            addEventListener: (_type: string, handler: () => void) => { vehicleCsvImportHandler = handler; },
          },
        ];
        return [];
      },
      querySelector: () => null,
    } as unknown as HTMLDivElement;

    vi.stubGlobal("document", {
      querySelector: () => root,
      createElement: (tag: string) => {
        if (tag !== "input") throw new Error(`Unexpected element: ${tag}`);
        importInput = { files: null, onchange: null, click: () => undefined };
        return importInput;
      },
    });
    vi.stubGlobal("window", { alert: (message: string) => { alertMessage = message; } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads saved data before rendering the application", async () => {
    let resolveLoad!: (data: LocalData) => void;
    vi.mocked(loadDatabaseSnapshot).mockReturnValueOnce(new Promise((resolve) => { resolveLoad = (data) => resolve({ data, revision: 3 }); }));

    await import("../src/main");

    expect(loadDatabaseSnapshot).toHaveBeenCalledOnce();
    expect(markup).toContain("Loading your local data");
    expect(markup).not.toContain("Your cars");

    resolveLoad(emptyData);
    await vi.waitFor(() => expect(markup).toContain("Your cars"));
  });

  it("does not render a successful record import when saving fails", async () => {
    vi.mocked(loadDatabaseSnapshot).mockResolvedValueOnce({ data: emptyData, revision: 0 });
    vi.mocked(saveDatabase).mockRejectedValueOnce(new Error("Disk is unavailable."));

    await import("../src/main");
    await vi.waitFor(() => expect(markup).toContain("Your cars"));
    const markupBeforeImport = markup;
    const rendersBeforeImport = renderCount;

    recordImportHandler?.();
    expect(importInput).toBeDefined();
    importInput!.files = [{
      text: async () => expensesToCsv([]),
    }];
    await importInput!.onchange!();

    expect(saveDatabase).toHaveBeenCalledOnce();
    expect(alertMessage).toContain("Disk is unavailable.");
    expect(renderCount).toBe(rendersBeforeImport);
    expect(markup).toBe(markupBeforeImport);
  });

  it("rejects a backup with a different currency when the database has no amounts", async () => {
    vi.mocked(loadDatabaseSnapshot).mockResolvedValueOnce({ data: emptyData, revision: 0 });
    await import("../src/main");
    await vi.waitFor(() => expect(markup).toContain("Your cars"));

    backupImportHandler?.();
    importInput!.files = [{
      text: async () => JSON.stringify({
        format: "my-fuel-backup",
        schemaVersion: 1,
        exportedAt: "2026-01-01T00:00:00.000Z",
        data: { vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "CAD" },
      }),
    }];
    await importInput!.onchange!();

    expect(saveDatabase).not.toHaveBeenCalled();
    expect(alertMessage).toContain("different currency");
  });

  it("keeps the configured database currency when importing vehicles from CSV", async () => {
    vi.mocked(loadDatabaseSnapshot).mockResolvedValueOnce({ data: emptyData, revision: 0 });
    await import("../src/main");
    await vi.waitFor(() => expect(markup).toContain("Your cars"));

    vehicleCsvImportHandler?.();
    const vehicle = createVehicle({ name: "Imported car", type: "EV", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false }, "csv-car");
    importInput!.files = [{ text: async () => vehiclesToCsv([vehicle]) }];
    await importInput!.onchange!();

    expect(saveDatabase).toHaveBeenCalledWith({ ...emptyData, vehicles: [vehicle] }, 0);
  });
});
