import { beforeEach, describe, expect, it } from "vitest";
import { createVehicle } from "../src/core";
import { loadDatabase, saveDatabase } from "../src/storage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  failWrites = false;

  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return Array.from(this.values.keys())[index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("Storage is full.");
    this.values.set(key, String(value));
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
});

describe("local database persistence", () => {
  it("migrates the existing per-entity storage without losing records", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "legacy");
    storage.setItem("my-fuel:vehicles:v1", JSON.stringify([vehicle]));
    const data = loadDatabase();
    expect(data.vehicles).toEqual([vehicle]);
    expect(storage.getItem("my-fuel:database:v1")).not.toBeNull();
    expect(storage.getItem("my-fuel:vehicles:v1")).toBeNull();
  });

  it("keeps the previous complete snapshot if a write fails", () => {
    const original = {
      vehicles: [createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "saved")],
      fillUps: [],
      expenses: [],
    };
    saveDatabase(original);
    storage.failWrites = true;
    expect(() => saveDatabase({ vehicles: [], fillUps: [], expenses: [] })).toThrow("Storage is full.");
    storage.failWrites = false;
    expect(loadDatabase()).toEqual(original);
  });

  it("reports corrupt saved records instead of treating them as empty", () => {
    storage.setItem("my-fuel:database:v1", '{"vehicles":[{"id":"bad"}],"fillUps":[],"expenses":[]}');
    expect(() => loadDatabase()).toThrow(/invalid vehicle record/);
  });
});
