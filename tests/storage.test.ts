import { beforeEach, describe, expect, it } from "vitest";
import { indexedDB } from "fake-indexeddb";
// @ts-expect-error fake-indexeddb omits declarations for this exported test helper.
import FDBObjectStore from "fake-indexeddb/lib/FDBObjectStore";
import { createVehicle } from "../src/core";
import { clearDatabase, loadDatabase, saveDatabase } from "../src/storage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return Array.from(this.values.keys())[index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, String(value)); }
}

const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "saved");
const emptyData = { vehicles: [], fillUps: [], expenses: [] };
let storage: MemoryStorage;

async function resetDatabase(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("my-fuel-db");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: indexedDB });
  await resetDatabase();
});

describe("IndexedDB database persistence", () => {
  it("migrates existing per-entity records into one snapshot", async () => {
    storage.setItem("my-fuel:vehicles:v1", JSON.stringify([vehicle]));
    await expect(loadDatabase()).resolves.toEqual({ vehicles: [vehicle], fillUps: [], expenses: [] });
    expect(storage.getItem("my-fuel:vehicles:v1")).toBeNull();
    await expect(loadDatabase()).resolves.toEqual({ vehicles: [vehicle], fillUps: [], expenses: [] });
  });

  it("keeps legacy keys until the migrated snapshot succeeds", async () => {
    storage.setItem("my-fuel:vehicles:v1", JSON.stringify([vehicle]));
    const originalPut = FDBObjectStore.prototype.put;
    FDBObjectStore.prototype.put = function () { throw new Error("IndexedDB is unavailable."); } as typeof originalPut;
    await expect(loadDatabase()).rejects.toThrow("IndexedDB is unavailable.");
    expect(storage.getItem("my-fuel:vehicles:v1")).not.toBeNull();
    FDBObjectStore.prototype.put = originalPut;
  });

  it("removes all legacy keys after a successful migration", async () => {
    storage.setItem("my-fuel:vehicles:v1", JSON.stringify([vehicle]));
    storage.setItem("my-fuel:fill-ups:v1", "[]");
    storage.setItem("my-fuel:expenses:v1", "[]");
    await loadDatabase();
    expect(storage.getItem("my-fuel:vehicles:v1")).toBeNull();
    expect(storage.getItem("my-fuel:fill-ups:v1")).toBeNull();
    expect(storage.getItem("my-fuel:expenses:v1")).toBeNull();
  });

  it("preserves the prior complete snapshot when a transaction fails", async () => {
    const original = { vehicles: [vehicle], fillUps: [], expenses: [] };
    await saveDatabase(original);
    const originalPut = FDBObjectStore.prototype.put;
    FDBObjectStore.prototype.put = function () { throw new Error("Storage is full."); } as typeof originalPut;
    await expect(saveDatabase(emptyData)).rejects.toThrow("Storage is full.");
    FDBObjectStore.prototype.put = originalPut;
    await expect(loadDatabase()).resolves.toEqual(original);
  });

  it("reports corrupt snapshots instead of returning an empty database", async () => {
    const request = indexedDB.open("my-fuel-db", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshot");
    await new Promise<void>((resolve, reject) => {
      request.onsuccess = () => {
        const tx = request.result.transaction("snapshot", "readwrite");
        tx.objectStore("snapshot").put({ vehicles: [{ id: "bad" }], fillUps: [], expenses: [] }, "v1");
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    await expect(loadDatabase()).rejects.toThrow(/invalid vehicle record/);
  });

  it("does not mistake a stored undefined snapshot for a missing snapshot", async () => {
    storage.setItem("my-fuel:vehicles:v1", JSON.stringify([vehicle]));
    const request = indexedDB.open("my-fuel-db", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshot");
    await new Promise<void>((resolve, reject) => {
      request.onsuccess = () => {
        const tx = request.result.transaction("snapshot", "readwrite");
        tx.objectStore("snapshot").put(undefined, "v1");
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });

    await expect(loadDatabase()).rejects.toThrow(/incomplete/);
    expect(storage.getItem("my-fuel:vehicles:v1")).not.toBeNull();
  });

  it("retains the snapshot after a restart", async () => {
    const data = { vehicles: [vehicle], fillUps: [], expenses: [] };
    await saveDatabase(data);
    await expect(loadDatabase()).resolves.toEqual(data);
  });

  it("clears the canonical snapshot", async () => {
    await saveDatabase({ vehicles: [vehicle], fillUps: [], expenses: [] });
    await clearDatabase();
    await expect(loadDatabase()).resolves.toEqual(emptyData);
  });
});
