import { describe, expect, it } from "vitest";
import { averageConsumption, chargingSessionsFromCsv, chargingSessionsToCsv, costsForMonth, createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle, currentOdometerKm, encodeCsvCell, expensesFromCsv, expensesToCsv, fillUpsFromCsv, fillUpsToCsv, lifetimeMetrics, maintenanceRecordsFromCsv, maintenanceRecordsToCsv, maintenanceStatus, parseChargingSessionRecord, parseMaintenanceRecord, syncVehicleOdometers, totalCost, validateVehicle, vehiclesFromCsv, vehiclesToCsv, completedFuelIntervals } from "../src/core";
import { parseBackup, serializeBackup } from "../src/backup";
import { mergeImportedData, previewJsonBackup } from "../src/portability";
import { DEFAULT_PREFERENCES, loadPreferences, parsePreferences, resetPreferences, savePreferences, validatePreferences } from "../src/preferences";
import { convertDistance, convertEfficiency, convertEnergyEfficiency, convertVolume, deriveAnalytics } from "../src/analytics";

function intervalFillUp(id: string, vehicleId: string, date: string, odometerKm: number, liters: number, fullTank: boolean) {
  return createFillUp({ vehicleId, date, odometerKm, liters, totalAmount: liters, fullTank, notes: "" }, id);
}

describe("vehicle domain", () => {
  it("requires a name and type", () => {
    expect(validateVehicle({ name: "", type: "", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false })).toEqual(["Name is required.", "Type is required."]);
  });
  it("creates a trimmed vehicle", () => {
    const vehicle = createVehicle({ name: "  Daily  ", type: " EV ", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false }, "test-id");
    expect(vehicle).toMatchObject({ id: "test-id", name: "Daily", type: "EV" });
  });
  it("quotes CSV values safely", () => {
    expect(encodeCsvCell("A, B")).toBe('"A, B"');
    expect(encodeCsvCell("=1+1")).toBe("'=1+1");
    expect(vehiclesToCsv([])).toBe("id,name,type,year,notes,powertrain,tcoEnabled,createdAt");
  });
  it("round-trips vehicle CSV", () => {
    const original = createVehicle({ name: "Family, car", type: "EV", year: 2025, notes: "Home\ncharger", powertrain: "electric", tcoEnabled: true }, "csv-id");
    expect(vehiclesFromCsv(vehiclesToCsv([original]))).toEqual([original]);
  });
  it("round-trips CSV fields with commas, newlines, formula prefixes, and embedded quotes", () => {
    const original = createFillUp({
      vehicleId: "v",
      date: "2026-01-01",
      odometerKm: 100,
      liters: 10,
      totalAmount: 12.5,
      fullTank: true,
      notes: '=Pump, service\n"premium" grade',
    }, "quoted-csv-id");
    const csv = fillUpsToCsv([original]);

    expect(csv).toContain("'=Pump");
    expect(csv).toContain("\n\"\"premium\"\" grade");
    expect(fillUpsFromCsv(csv)).toEqual([original]);
  });
  it("calculates consumption only with usable distance", () => {
    const records = [
      createFillUp({ vehicleId: "v", date: "2026-01-01", odometerKm: 1000, liters: 20, totalAmount: 100, fullTank: true, notes: "" }, "a"),
      createFillUp({ vehicleId: "v", date: "2026-01-10", odometerKm: 1200, liters: 18, totalAmount: 90, fullTank: true, notes: "" }, "b"),
    ];
    expect(averageConsumption(records)).toBe(9);
    expect(() => createExpense({ vehicleId: "v", date: "2026-01-01", category: "", amount: 1, notes: "" })).toThrow();
  });
  it("round-trips fill-up and expense CSV records", () => {
    const fillUp = createFillUp({ vehicleId: "v", date: "2026-01-01", odometerKm: 100, liters: 10, totalAmount: 0.29, fullTank: true, notes: "=station" }, "fill-id");
    const expense = createExpense({ vehicleId: "v", date: "2026-01-02", category: "Repair", amount: 25, notes: "=brakes" }, "expense-id");
    expect(fillUpsFromCsv(fillUpsToCsv([fillUp]))).toEqual([fillUp]);
    expect(expensesFromCsv(expensesToCsv([expense]))).toEqual([expense]);
  });
  it("round-trips charging and maintenance CSV records", () => {
    const charging = createChargingSession({ vehicleId: "v", date: "2026-01-03", odometerKm: 101, kWh: 5, totalAmount: 1.25, chargerType: "home", location: "Garage, main", notes: "=do not execute" }, "charge-id");
    const maintenance = createMaintenanceRecord({ vehicleId: "v", date: "2026-01-04", odometerKm: 102, category: "Repair", cost: 30, provider: "Local shop", notes: "Filter,=brakes" }, "maint-id");
    expect(chargingSessionsFromCsv(chargingSessionsToCsv([charging]))).toEqual([charging]);
    expect(maintenanceRecordsFromCsv(maintenanceRecordsToCsv([maintenance]))).toEqual([maintenance]);
  });
  it("rejects malformed CSV quoting and duplicate imported IDs", () => {
    expect(() => fillUpsFromCsv('id,vehicleId,date,odometerKm,liters,totalAmount,fullTank,notes\r\nid,v,2026-01-01,1,1,1,true,bad"quote')).toThrow(/quote/);
    const row = "same,v,2026-01-01,1,1,1,true,";
    expect(() => fillUpsFromCsv(`id,vehicleId,date,odometerKm,liters,totalAmount,fullTank,notes\r\n${row}\r\n${row}`)).toThrow(/duplicate fill-up IDs/);
  });
  it("calculates the 5000 km maintenance recommendation", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false, currentOdometerKm: 12400, latestMaintenanceOdometerKm: 10000, latestMaintenanceDate: "2026-01-01", oilType: "full-synthetic" }, "maintenance-id");
    expect(maintenanceStatus(vehicle)).toMatchObject({ nextDueKm: 15000, remainingKm: 2600, label: "2,600 km remaining" });
    expect(maintenanceStatus({ ...vehicle, currentOdometerKm: 15000 }).label).toBe("Maintenance due");
  });
  it("advances the odometer and calculates lifetime economy from fill-ups", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false, currentOdometerKm: 1000 }, "lifetime-id");
    const records = [
      createFillUp({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 1000, liters: 20, totalAmount: 100, fullTank: true, notes: "" }, "first"),
      createFillUp({ vehicleId: vehicle.id, date: "2026-01-10", odometerKm: 1300, liters: 30, totalAmount: 150, fullTank: true, notes: "" }, "second"),
    ];
    expect(currentOdometerKm(vehicle, records)).toBe(1300);
    expect(lifetimeMetrics(records, vehicle.id)).toMatchObject({ distanceKm: 300, liters: 30, kmPerLiter: 10 });
    expect(syncVehicleOdometers([vehicle], records)[0].currentOdometerKm).toBe(1300);
  });
  it("derives completed intervals including partial-fill liters and source record IDs", () => {
    const records = [
      intervalFillUp("start", "v", "2026-01-01", 1000, 10, true),
      intervalFillUp("partial", "v", "2026-01-05", 1100, 8, false),
      intervalFillUp("end", "v", "2026-01-10", 1200, 12, true),
    ];

    expect(completedFuelIntervals(records)).toEqual([{
      vehicleId: "v",
      startFillUpId: "start",
      endFillUpId: "end",
      fillUpIds: ["start", "partial", "end"],
      distanceKm: 200,
      liters: 20,
      kmPerLiter: 10,
    }]);
  });
  it("keeps interleaved same-day vehicle intervals separate", () => {
    const date = "2026-02-01";
    const records = [
      intervalFillUp("a-start", "a", date, 1000, 10, true),
      intervalFillUp("b-start", "b", date, 50000, 15, true),
      intervalFillUp("a-partial", "a", date, 1100, 8, false),
      intervalFillUp("b-partial", "b", date, 50100, 25, false),
      intervalFillUp("a-end", "a", date, 1200, 12, true),
      intervalFillUp("b-end", "b", date, 50200, 15, true),
    ];

    expect(completedFuelIntervals(records)).toEqual([
      {
        vehicleId: "a",
        startFillUpId: "a-start",
        endFillUpId: "a-end",
        fillUpIds: ["a-start", "a-partial", "a-end"],
        distanceKm: 200,
        liters: 20,
        kmPerLiter: 10,
      },
      {
        vehicleId: "b",
        startFillUpId: "b-start",
        endFillUpId: "b-end",
        fillUpIds: ["b-start", "b-partial", "b-end"],
        distanceKm: 200,
        liters: 40,
        kmPerLiter: 5,
      },
    ]);
  });
  it("omits intervals whose fuel total depends on tied partial and full-tank record order", () => {
    const records = [
      intervalFillUp("start", "v", "2026-03-01", 1000, 10, true),
      intervalFillUp("ambiguous-partial", "v", "2026-03-02", 1100, 5, false),
      intervalFillUp("ambiguous-full", "v", "2026-03-02", 1100, 10, true),
      intervalFillUp("recovery-full", "v", "2026-03-03", 1200, 10, true),
      intervalFillUp("later-partial", "v", "2026-03-04", 1300, 5, false),
      intervalFillUp("later-full", "v", "2026-03-05", 1400, 10, true),
    ];
    const expected = [{
      vehicleId: "v",
      startFillUpId: "recovery-full",
      endFillUpId: "later-full",
      fillUpIds: ["recovery-full", "later-partial", "later-full"],
      distanceKm: 200,
      liters: 15,
      kmPerLiter: 200 / 15,
    }];

    expect(completedFuelIntervals(records)).toEqual(expected);
    expect(completedFuelIntervals([
      records[0],
      records[2],
      records[1],
      ...records.slice(3),
    ])).toEqual(expected);
  });
  it("omits intervals whose fuel total depends on tied full-tank record order", () => {
    const records = [
      intervalFillUp("start", "v", "2026-04-01", 1000, 10, true),
      intervalFillUp("ambiguous-full-a", "v", "2026-04-02", 1100, 8, true),
      intervalFillUp("ambiguous-full-b", "v", "2026-04-02", 1100, 12, true),
      intervalFillUp("recovery-full", "v", "2026-04-03", 1200, 10, true),
      intervalFillUp("later-partial", "v", "2026-04-04", 1300, 5, false),
      intervalFillUp("later-full", "v", "2026-04-05", 1400, 10, true),
    ];
    const expected = [{
      vehicleId: "v",
      startFillUpId: "recovery-full",
      endFillUpId: "later-full",
      fillUpIds: ["recovery-full", "later-partial", "later-full"],
      distanceKm: 200,
      liters: 15,
      kmPerLiter: 200 / 15,
    }];

    expect(completedFuelIntervals(records)).toEqual(expected);
    expect(completedFuelIntervals([
      records[0],
      records[2],
      records[1],
      ...records.slice(3),
    ])).toEqual(expected);
  });
  it("omits a baseline and an unfinished interval", () => {
    const baseline = intervalFillUp("baseline", "v", "2026-03-01", 1000, 10, true);
    const partial = intervalFillUp("partial", "v", "2026-03-05", 1100, 8, false);

    expect(completedFuelIntervals([baseline])).toEqual([]);
    expect(completedFuelIntervals([baseline, partial])).toEqual([]);
  });
  it("skips non-positive distances and uses each closing full tank as the next baseline", () => {
    const records = [
      intervalFillUp("start", "v", "2026-04-01", 1000, 10, true),
      intervalFillUp("before-equal", "v", "2026-04-02", 1050, 4, false),
      intervalFillUp("equal-close", "v", "2026-04-03", 1000, 7, true),
      intervalFillUp("after-equal", "v", "2026-04-04", 1050, 5, false),
      intervalFillUp("valid-close", "v", "2026-04-05", 1100, 7, true),
      intervalFillUp("before-decrease", "v", "2026-04-06", 1150, 3, false),
      intervalFillUp("decrease-close", "v", "2026-04-07", 1050, 8, true),
      intervalFillUp("after-decrease", "v", "2026-04-08", 1100, 6, false),
      intervalFillUp("final-close", "v", "2026-04-09", 1200, 9, true),
    ];

    expect(completedFuelIntervals(records)).toEqual([
      {
        vehicleId: "v",
        startFillUpId: "equal-close",
        endFillUpId: "valid-close",
        fillUpIds: ["equal-close", "after-equal", "valid-close"],
        distanceKm: 100,
        liters: 12,
        kmPerLiter: 100 / 12,
      },
      {
        vehicleId: "v",
        startFillUpId: "decrease-close",
        endFillUpId: "final-close",
        fillUpIds: ["decrease-close", "after-decrease", "final-close"],
        distanceKm: 150,
        liters: 15,
        kmPerLiter: 10,
      },
    ]);
  });
  it("derives synced odometers from fill-ups and charging without lowering manual readings", () => {
    const vehicle = createVehicle({ name: "Electric", type: "EV", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false, currentOdometerKm: 1200 }, "shared-odometer");
    const fillUp = createFillUp({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 1500, liters: 10, totalAmount: 20, fullTank: true, notes: "" }, "odometer-fill");
    const charging = createChargingSession({ vehicleId: vehicle.id, date: "2026-01-02", odometerKm: 1800, kWh: 5, totalAmount: 4, chargerType: "home", location: "", notes: "" }, "odometer-charge");

    expect(syncVehicleOdometers([vehicle], [fillUp], [charging])[0].currentOdometerKm).toBe(1800);
    expect(syncVehicleOdometers([vehicle], [], [charging])[0].currentOdometerKm).toBe(1800);
    expect(syncVehicleOdometers([{ ...vehicle, currentOdometerKm: 2000 }], [fillUp], [charging])[0].currentOdometerKm).toBe(2000);
  });
  it("calculates consumption only across complete full-tank intervals per vehicle", () => {
    const records = [
      createFillUp({ vehicleId: "a", date: "2026-01-01", odometerKm: 1000, liters: 20, totalAmount: 100, fullTank: true, notes: "" }, "a1"),
      createFillUp({ vehicleId: "a", date: "2026-01-05", odometerKm: 1100, liters: 10, totalAmount: 50, fullTank: false, notes: "" }, "a2"),
      createFillUp({ vehicleId: "b", date: "2026-01-06", odometerKm: 5000, liters: 40, totalAmount: 200, fullTank: true, notes: "" }, "b1"),
      createFillUp({ vehicleId: "a", date: "2026-01-10", odometerKm: 1200, liters: 10, totalAmount: 50, fullTank: true, notes: "" }, "a3"),
      createFillUp({ vehicleId: "b", date: "2026-01-15", odometerKm: 5200, liters: 20, totalAmount: 100, fullTank: true, notes: "" }, "b2"),
      createFillUp({ vehicleId: "a", date: "2026-01-20", odometerKm: 1300, liters: 8, totalAmount: 40, fullTank: false, notes: "" }, "a4"),
    ];
    expect(averageConsumption(records, "a")).toBe(10);
    expect(averageConsumption(records, "b")).toBe(10);
    expect(lifetimeMetrics(records)).toEqual({ distanceKm: 400, liters: 40, kmPerLiter: 10 });
  });
  it("rejects impossible dates and amounts with sub-cent precision", () => {
    expect(() => createFillUp({ vehicleId: "v", date: "2026-02-30", odometerKm: 1, liters: 1, totalAmount: 1, fullTank: true, notes: "" })).toThrow();
    expect(() => createExpense({ vehicleId: "v", date: "2026-02-28", category: "Repair", amount: 1.001, notes: "" })).toThrow();
  });
  it("sums costs in cents and by calendar month", () => {
    const fillUp = createFillUp({ vehicleId: "v", date: "2026-02-01", odometerKm: 1, liters: 1, totalAmount: 0.1, fullTank: false, notes: "" }, "cost-fill");
    const febExpense = createExpense({ vehicleId: "v", date: "2026-02-28", category: "Repair", amount: 0.2, notes: "" }, "cost-feb");
    const marExpense = createExpense({ vehicleId: "v", date: "2026-03-01", category: "Repair", amount: 0.3, notes: "" }, "cost-mar");
    expect(totalCost([fillUp], [febExpense, marExpense])).toBe(0.6);
    expect(costsForMonth([fillUp], [febExpense, marExpense], "2026-02")).toBe(0.3);
    expect(() => costsForMonth([], [], "2026-13")).toThrow();
  });
  it("creates and parses charging sessions and maintenance records", () => {
    const charging = createChargingSession({ vehicleId: "plug-in", date: "2026-02-01", odometerKm: 1200, kWh: 18.5, totalAmount: 4.25, chargerType: "home", location: "Garage", notes: "Overnight" }, "charging-id");
    const maintenance = createMaintenanceRecord({ vehicleId: "plug-in", date: "2026-02-02", odometerKm: 1200, category: "Tire rotation", cost: 25.5, provider: "Local shop", notes: "" }, "maintenance-id");
    expect(parseChargingSessionRecord(charging)).toEqual(charging);
    expect(parseMaintenanceRecord(maintenance)).toEqual(maintenance);
    expect(() => parseMaintenanceRecord({ ...maintenance, provider: undefined })).toThrow(/invalid maintenance record/);
  });
  it("rejects impossible dates and sub-cent values in charging and maintenance records", () => {
    expect(() => createChargingSession({ vehicleId: "plug-in", date: "2026-02-30", odometerKm: 1, kWh: 1, totalAmount: 1, chargerType: "public", location: "", notes: "" })).toThrow();
    expect(() => createChargingSession({ vehicleId: "plug-in", date: "2026-02-28", odometerKm: 1, kWh: 1, totalAmount: 1.001, chargerType: "public", location: "", notes: "" })).toThrow();
    expect(() => createChargingSession({ vehicleId: "plug-in", date: "2026-02-28", odometerKm: 1, kWh: 1, totalAmount: -0.01, chargerType: "public", location: "", notes: "" })).toThrow();
    expect(() => createMaintenanceRecord({ vehicleId: "plug-in", date: "2026-02-30", odometerKm: 1, category: "Repair", cost: 1, provider: "", notes: "" })).toThrow();
    expect(() => createMaintenanceRecord({ vehicleId: "plug-in", date: "2026-02-28", odometerKm: 1, category: "Repair", cost: 1.001, provider: "", notes: "" })).toThrow();
    expect(() => createMaintenanceRecord({ vehicleId: "plug-in", date: "2026-02-28", odometerKm: 1, category: "Repair", cost: -0.01, provider: "", notes: "" })).toThrow();
  });
});

describe("local backup", () => {
  it("round-trips all records with IDs and relationships", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "plug-in-hybrid", tcoEnabled: false }, "backup-car");
    const fillUp = createFillUp({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 100, liters: 10, totalAmount: 50, fullTank: true, notes: "" }, "backup-fill");
    const expense = createExpense({ vehicleId: vehicle.id, date: "2026-01-02", category: "Repair", amount: 25, notes: "" }, "backup-expense");
    const chargingSession = createChargingSession({ vehicleId: vehicle.id, date: "2026-01-03", odometerKm: 101, kWh: 5, totalAmount: 1.25, chargerType: "home", location: "Garage", notes: "" }, "backup-charging");
    const maintenanceRecord = createMaintenanceRecord({ vehicleId: vehicle.id, date: "2026-01-04", odometerKm: 102, category: "Repair", cost: 30, provider: "Local shop", notes: "" }, "backup-maintenance");
    const data = { vehicles: [vehicle], fillUps: [fillUp], expenses: [expense], chargingSessions: [chargingSession], maintenanceRecords: [maintenanceRecord], currency: DEFAULT_PREFERENCES.currency };
    expect(parseBackup(serializeBackup(data))).toEqual(data);
  });

  it("previews valid JSON imports and reports replacement counts with imported-wins merges", () => {
    const currentVehicle = createVehicle({ name: "Current", type: "Sedan", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false }, "car");
    const importedVehicle = createVehicle({ name: "Imported", type: "SUV", year: 2026, notes: "", powertrain: "electric", tcoEnabled: true }, "car");
    const current = { vehicles: [currentVehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };
    const imported = { ...current, vehicles: [importedVehicle] };
    const preview = previewJsonBackup(serializeBackup(imported), current);
    expect(preview).toMatchObject({ validCount: 1, replacementCount: 1, skippedCount: 0, invalidCount: 0, errors: [] });
    expect(mergeImportedData(current, imported).vehicles).toEqual([importedVehicle]);
  });

  it("includes imported charging readings when synchronizing vehicle odometers", () => {
    const vehicle = createVehicle({ name: "Imported EV", type: "EV", year: 2025, notes: "", powertrain: "electric", tcoEnabled: false, currentOdometerKm: 1000 }, "imported-ev");
    const current = { vehicles: [vehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };
    const imported = {
      ...current,
      chargingSessions: [createChargingSession({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 2000, kWh: 5, totalAmount: 2, chargerType: "home", location: "", notes: "" }, "imported-charge")],
    };

    expect(mergeImportedData(current, imported).vehicles[0].currentOdometerKm).toBe(2000);
  });

  it("rejects corrupt, wrong-version, oversized, and relationship-missing JSON candidates", () => {
    const current = { vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };
    expect(previewJsonBackup("{", current).invalidCount).toBe(1);
    expect(previewJsonBackup(JSON.stringify({ format: "my-fuel-backup", schemaVersion: 2, exportedAt: "2026-01-01T00:00:00.000Z", data: current }), current).invalidCount).toBe(1);
    expect(previewJsonBackup(" ".repeat(5 * 1024 * 1024 + 1), current)).toMatchObject({ invalidCount: 1 });

    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "car");
    const fillUp = createFillUp({ vehicleId: "missing", date: "2026-01-01", odometerKm: 100, liters: 10, totalAmount: 50, fullTank: true, notes: "" }, "fill");
    const missingRelationship = { vehicles: [vehicle], fillUps: [fillUp], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };
    const envelope = { format: "my-fuel-backup", schemaVersion: 1, exportedAt: "2026-01-01T00:00:00.000Z", data: missingRelationship };
    expect(previewJsonBackup(JSON.stringify(envelope), current).invalidCount).toBe(1);
  });

  it("rejects a different imported currency even when the database has no amounts", () => {
    const current = { vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "PHP" };
    const imported = { ...current, currency: "CAD" };
    const backup = serializeBackup(imported);

    expect(previewJsonBackup(backup, current)).toMatchObject({ invalidCount: 1, validCount: 0 });
    expect(previewJsonBackup(backup, current).errors.join(" ")).toMatch(/different currency/);
    expect(() => mergeImportedData(current, imported)).toThrow(/different currency/);
  });

  describe("preferences and analytics", () => {
    it("validates and defaults persisted preferences", () => {
      expect(parsePreferences({ theme: "dark", distanceUnit: "mi", volumeUnit: "gal", efficiencyUnit: "mpg", energyUnit: "miKwh", currency: "CAD" }))
        .toEqual({ theme: "dark", distanceUnit: "mi", volumeUnit: "gal", efficiencyUnit: "mpg", energyUnit: "miKwh", currency: "CAD" });
      expect(validatePreferences({ ...DEFAULT_PREFERENCES, theme: "sepia", currency: "ZZZ" })).toEqual([
        "Theme is invalid.",
        "Currency must be a three-letter ISO 4217 code.",
      ]);
    });

    it("persists preferences locally and resets them to defaults", () => {
      const values = new Map<string, string>();
      const storage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      };
      const changed = { ...DEFAULT_PREFERENCES, theme: "light" as const, distanceUnit: "mi" as const };
      expect(savePreferences(changed, storage)).toEqual(changed);
      expect(loadPreferences(storage)).toEqual(changed);
      expect(resetPreferences(storage)).toEqual(DEFAULT_PREFERENCES);
      expect(loadPreferences(storage)).toEqual(DEFAULT_PREFERENCES);
    });

    it("converts canonical units without changing stored values", () => {
      expect(convertDistance(100, "mi")).toBeCloseTo(62.1371, 3);
      expect(convertVolume(10, "gal")).toBeCloseTo(2.64172, 3);
      expect(convertEfficiency(8, "kmL")).toBe(12.5);
      expect(convertEfficiency(8, "mpg")).toBeCloseTo(29.4018, 3);
      expect(convertEnergyEfficiency(18, "miKwh")).toBeCloseTo(3.451, 2);
    });

    it("keeps analytics distance and weighted fuel economy based on completed intervals", () => {
      const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "analytics-interval-car");
      const fillUps = [
        intervalFillUp("baseline", vehicle.id, "2026-01-01", 1000, 10, true),
        intervalFillUp("first-close", vehicle.id, "2026-01-10", 1200, 12, true),
        intervalFillUp("second-close", vehicle.id, "2026-01-20", 1500, 12, true),
      ];

      const summary = deriveAnalytics({
        vehicles: [vehicle],
        fillUps,
        expenses: [],
        chargingSessions: [],
        maintenanceRecords: [],
        currency: DEFAULT_PREFERENCES.currency,
      }, DEFAULT_PREFERENCES);

      expect(summary.distanceKm).toBe(500);
      expect(summary.fuelEfficiencyL100Km).toBe(4.8);
    });

    it("derives complete interval kWh/100 km and cost per distance", () => {
      const vehicle = createVehicle({ name: "EV", type: "Hatchback", year: 2025, notes: "", powertrain: "electric", tcoEnabled: true }, "analytics-ev");
      const data = {
        vehicles: [vehicle],
        fillUps: [],
        expenses: [],
        chargingSessions: [
          createChargingSession({ vehicleId: vehicle.id, date: "2026-02-01", odometerKm: 1000, kWh: 20, totalAmount: 8, chargerType: "home", location: "", notes: "" }, "charge-a"),
          createChargingSession({ vehicleId: vehicle.id, date: "2026-02-10", odometerKm: 1200, kWh: 36, totalAmount: 14.4, chargerType: "home", location: "", notes: "" }, "charge-b"),
        ],
        maintenanceRecords: [],
        currency: DEFAULT_PREFERENCES.currency,
      };
      const summary = deriveAnalytics(data, DEFAULT_PREFERENCES);
      expect(summary.energyEfficiencyKwhPer100Km).toBe(18);
      expect(summary.costPerKm).toBeCloseTo(0.112, 5);
      expect(summary.tcoEstimate).toBeCloseTo(0.112, 5);
    });

    it("preserves database currency through backup and legacy backup migration", () => {
      const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "currency-car");
      const data = { vehicles: [vehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: "CAD" };
      expect(parseBackup(serializeBackup(data))).toEqual(data);

      const legacyBackup = {
        format: "my-fuel-backup",
        schemaVersion: 1,
        exportedAt: "2026-01-01T00:00:00.000Z",
        data: { vehicles: [vehicle], fillUps: [], expenses: [] },
      };
      expect(parseBackup(JSON.stringify(legacyBackup)).currency).toBe(DEFAULT_PREFERENCES.currency);
    });

    it("does not combine plug-in-hybrid fuel and charging intervals for cost or TCO distance", () => {
      const vehicle = createVehicle({ name: "Plug-in", type: "Wagon", year: 2025, notes: "", powertrain: "plug-in-hybrid", tcoEnabled: true }, "analytics-phev");
      const fillUps = [
        createFillUp({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 1000, liters: 20, totalAmount: 40, fullTank: true, notes: "" }, "phev-fuel-a"),
        createFillUp({ vehicleId: vehicle.id, date: "2026-01-10", odometerKm: 1200, liters: 16, totalAmount: 32, fullTank: true, notes: "" }, "phev-fuel-b"),
      ];
      const chargingSessions = [
        createChargingSession({ vehicleId: vehicle.id, date: "2026-01-02", odometerKm: 1010, kWh: 10, totalAmount: 5, chargerType: "home", location: "", notes: "" }, "phev-charge-a"),
        createChargingSession({ vehicleId: vehicle.id, date: "2026-01-12", odometerKm: 1250, kWh: 24, totalAmount: 12, chargerType: "home", location: "", notes: "" }, "phev-charge-b"),
      ];
      const summary = deriveAnalytics({
        vehicles: [vehicle],
        fillUps,
        expenses: [],
        chargingSessions,
        maintenanceRecords: [],
        currency: DEFAULT_PREFERENCES.currency,
      }, DEFAULT_PREFERENCES);

      expect(summary.fuelEfficiencyL100Km).toBe(8);
      expect(summary.energyEfficiencyKwhPer100Km).toBe(10);
      expect(summary.distanceKm).toBeNull();
      expect(summary.costPerKm).toBeNull();
      expect(summary.tcoEstimate).toBeNull();
      expect(summary.vehicleComparison[0]).toMatchObject({ distanceKm: null, costPerKm: null });
    });

    it("groups trends by record calendar month and excludes incomplete intervals", () => {
      const vehicle = createVehicle({ name: "Hybrid", type: "Wagon", year: 2025, notes: "", powertrain: "plug-in-hybrid", tcoEnabled: true }, "analytics-hybrid");
      const fillUps = [
        createFillUp({ vehicleId: vehicle.id, date: "2026-01-31", odometerKm: 1000, liters: 20, totalAmount: 40, fullTank: true, notes: "" }, "fuel-a"),
        createFillUp({ vehicleId: vehicle.id, date: "2026-02-01", odometerKm: 1200, liters: 16, totalAmount: 32, fullTank: true, notes: "" }, "fuel-b"),
        createFillUp({ vehicleId: vehicle.id, date: "2026-03-01", odometerKm: 1400, liters: 15, totalAmount: 30, fullTank: false, notes: "" }, "fuel-c"),
      ];
      const feb = createExpense({ vehicleId: vehicle.id, date: "2026-02-28", category: "Repair", amount: 25, notes: "" }, "expense-feb");
      const summary = deriveAnalytics({ vehicles: [vehicle], fillUps, expenses: [feb], chargingSessions: [], maintenanceRecords: [], currency: DEFAULT_PREFERENCES.currency }, DEFAULT_PREFERENCES, new Date("2026-03-15T12:00:00"));
      expect(summary.monthlyTrend.map(({ month }) => month)).toEqual(["2026-01", "2026-02", "2026-03"]);
      expect(summary.monthlyTrend.map(({ total }) => total)).toEqual([40, 57, 30]);
      expect(summary.fuelEfficiencyL100Km).toBe(8);
    });

    it("withholds amounts when the database currency is unavailable or inconsistent", () => {
      const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: true }, "analytics-car");
      const expense = createExpense({ vehicleId: vehicle.id, date: "2026-02-01", category: "Repair", amount: 20, notes: "" }, "analytics-cost");
      const data = { vehicles: [vehicle], fillUps: [], expenses: [expense], chargingSessions: [], maintenanceRecords: [], currency: DEFAULT_PREFERENCES.currency };
      expect(deriveAnalytics(data, { ...DEFAULT_PREFERENCES, currency: "" })).toMatchObject({
        totalCost: null,
        currencyNotice: expect.any(String),
      });
      expect(deriveAnalytics({ ...data, currency: "ZZZ" }, DEFAULT_PREFERENCES)).toMatchObject({
        totalCost: null,
        currencyNotice: expect.any(String),
      });
      expect(deriveAnalytics({ ...data, currency: "EUR" }, { ...DEFAULT_PREFERENCES, currency: "USD" })).toMatchObject({
        totalCost: null,
        currencyNotice: expect.any(String),
      });
    });
  });
  it("restores older backups without the newer entity lists", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "older-backup-car");
    const backup = { format: "my-fuel-backup", schemaVersion: 1, exportedAt: "2026-01-01T00:00:00.000Z", data: { vehicles: [vehicle], fillUps: [], expenses: [] } };
    expect(parseBackup(JSON.stringify(backup))).toEqual({ vehicles: [vehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [], currency: DEFAULT_PREFERENCES.currency });
  });
  it("rejects incomplete backups, duplicate IDs, and missing vehicle references", () => {
    expect(() => parseBackup('{"format":"my-fuel-backup","schemaVersion":1,"exportedAt":"2026-01-01T00:00:00.000Z","data":{"vehicles":[]}}')).toThrow(/must contain/);
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "duplicate");
    const fillUp = createFillUp({ vehicleId: vehicle.id, date: "2026-01-01", odometerKm: 100, liters: 10, totalAmount: 50, fullTank: true, notes: "" }, "fill");
    const data = { format: "my-fuel-backup", schemaVersion: 1, exportedAt: "2026-01-01T00:00:00.000Z", data: { vehicles: [vehicle, vehicle], fillUps: [fillUp], expenses: [], chargingSessions: [], maintenanceRecords: [] } };
    expect(() => parseBackup(JSON.stringify(data))).toThrow(/duplicate vehicle IDs/);
    expect(() => parseBackup(JSON.stringify({ ...data, data: { vehicles: [vehicle], fillUps: [{ ...fillUp, vehicleId: "missing" }], expenses: [] } }))).toThrow(/vehicle that does not exist/);
  });
  it("rejects duplicate domain IDs, missing relationships, and charging on incompatible vehicles", () => {
    const combustionVehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "combustion-car");
    const chargingSession = createChargingSession({ vehicleId: combustionVehicle.id, date: "2026-01-03", odometerKm: 101, kWh: 5, totalAmount: 1.25, chargerType: "home", location: "Garage", notes: "" }, "charge");
    const maintenanceRecord = createMaintenanceRecord({ vehicleId: combustionVehicle.id, date: "2026-01-04", odometerKm: 102, category: "Repair", cost: 30, provider: "Local shop", notes: "" }, "service");
    const base = { vehicles: [combustionVehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [maintenanceRecord], currency: DEFAULT_PREFERENCES.currency };
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [chargingSession, chargingSession] }))).toThrow(/duplicate charging session IDs/);
    expect(() => parseBackup(serializeBackup({ ...base, maintenanceRecords: [maintenanceRecord, maintenanceRecord] }))).toThrow(/duplicate maintenance record IDs/);
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [{ ...chargingSession, vehicleId: "missing" }] }))).toThrow(/vehicle that does not exist/);
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [chargingSession] }))).toThrow(/plug-in-hybrid or electric/);
    expect(() => parseBackup(serializeBackup({ ...base, maintenanceRecords: [{ ...maintenanceRecord, vehicleId: "missing" }] }))).toThrow(/vehicle that does not exist/);
  });
});
