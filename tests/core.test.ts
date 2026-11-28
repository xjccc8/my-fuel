import { describe, expect, it } from "vitest";
import { averageConsumption, costsForMonth, createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle, currentOdometerKm, encodeCsvCell, expensesFromCsv, expensesToCsv, fillUpsFromCsv, fillUpsToCsv, lifetimeMetrics, maintenanceStatus, parseChargingSessionRecord, parseMaintenanceRecord, syncVehicleOdometers, totalCost, validateVehicle, vehiclesFromCsv, vehiclesToCsv } from "../src/core";
import { parseBackup, serializeBackup } from "../src/backup";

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
    const data = { vehicles: [vehicle], fillUps: [fillUp], expenses: [expense], chargingSessions: [chargingSession], maintenanceRecords: [maintenanceRecord] };
    expect(parseBackup(serializeBackup(data))).toEqual(data);
  });
  it("restores older backups without the newer entity lists", () => {
    const vehicle = createVehicle({ name: "Daily", type: "Sedan", year: 2025, notes: "", powertrain: "combustion", tcoEnabled: false }, "older-backup-car");
    const backup = { format: "my-fuel-backup", schemaVersion: 1, exportedAt: "2026-01-01T00:00:00.000Z", data: { vehicles: [vehicle], fillUps: [], expenses: [] } };
    expect(parseBackup(JSON.stringify(backup))).toEqual({ vehicles: [vehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [] });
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
    const base = { vehicles: [combustionVehicle], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [maintenanceRecord] };
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [chargingSession, chargingSession] }))).toThrow(/duplicate charging session IDs/);
    expect(() => parseBackup(serializeBackup({ ...base, maintenanceRecords: [maintenanceRecord, maintenanceRecord] }))).toThrow(/duplicate maintenance record IDs/);
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [{ ...chargingSession, vehicleId: "missing" }] }))).toThrow(/vehicle that does not exist/);
    expect(() => parseBackup(serializeBackup({ ...base, chargingSessions: [chargingSession] }))).toThrow(/plug-in-hybrid or electric/);
    expect(() => parseBackup(serializeBackup({ ...base, maintenanceRecords: [{ ...maintenanceRecord, vehicleId: "missing" }] }))).toThrow(/vehicle that does not exist/);
  });
});
