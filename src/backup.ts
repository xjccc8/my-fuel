import { parseExpenseRecord, parseFillUpRecord, parseVehicleRecord, parseChargingSessionRecord, parseMaintenanceRecord, type ChargingSession, type Expense, type FillUp, type MaintenanceRecord, type Vehicle } from "./core";
import { DEFAULT_PREFERENCES, isCurrencyCode } from "./preferences";

export interface LocalData {
  vehicles: Vehicle[];
  fillUps: FillUp[];
  expenses: Expense[];
  chargingSessions: ChargingSession[];
  maintenanceRecords: MaintenanceRecord[];
  currency: string;
}

export interface BackupEnvelope {
  format: "my-fuel-backup";
  schemaVersion: 1;
  exportedAt: string;
  data: LocalData;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertUniqueIds<T extends { id: string }>(records: T[], label: string): void {
  const ids = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) throw new Error(`Backup contains duplicate ${label} IDs.`);
    ids.add(record.id);
  }
}

export function createBackup(data: LocalData, exportedAt = new Date().toISOString()): BackupEnvelope {
  if (Number.isNaN(Date.parse(exportedAt))) throw new Error("Backup export timestamp is invalid.");
  validateLocalData(data);
  return { format: "my-fuel-backup", schemaVersion: 1, exportedAt, data };
}

export function serializeBackup(data: LocalData): string {
  return JSON.stringify(createBackup(data), null, 2);
}

export function parseBackup(text: string): LocalData {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Backup is not valid JSON.");
  }
  if (!isRecord(value) || value.format !== "my-fuel-backup" || value.schemaVersion !== 1 ||
      typeof value.exportedAt !== "string" || Number.isNaN(Date.parse(value.exportedAt)) || !isRecord(value.data)) {
    throw new Error("This is not a supported My Fuel backup.");
  }
  const { vehicles, fillUps, expenses } = value.data;
  const chargingSessions = value.data.chargingSessions === undefined ? [] : value.data.chargingSessions;
  const maintenanceRecords = value.data.maintenanceRecords === undefined ? [] : value.data.maintenanceRecords;
  const currency = value.data.currency === undefined ? DEFAULT_PREFERENCES.currency : value.data.currency;
  if (!Array.isArray(vehicles) || !Array.isArray(fillUps) || !Array.isArray(expenses) ||
      !Array.isArray(chargingSessions) || !Array.isArray(maintenanceRecords)) {
    throw new Error("Backup must contain vehicle, fill-up, expense, charging-session, and maintenance-record lists.");
  }
  if (!isCurrencyCode(currency)) throw new Error("Backup database currency is invalid.");
  const data = {
    vehicles: vehicles.map(parseVehicleRecord),
    fillUps: fillUps.map(parseFillUpRecord),
    expenses: expenses.map(parseExpenseRecord),
    chargingSessions: chargingSessions.map(parseChargingSessionRecord),
    maintenanceRecords: maintenanceRecords.map(parseMaintenanceRecord),
    currency,
  };
  validateLocalData(data);
  return data;
}

export function validateLocalData(data: LocalData): void {
  if (!isCurrencyCode(data.currency)) throw new Error("Saved database currency is invalid.");
  const vehicles = data.vehicles.map(parseVehicleRecord);
  const fillUps = data.fillUps.map(parseFillUpRecord);
  const expenses = data.expenses.map(parseExpenseRecord);
  const chargingSessions = data.chargingSessions.map(parseChargingSessionRecord);
  const maintenanceRecords = data.maintenanceRecords.map(parseMaintenanceRecord);
  assertUniqueIds(vehicles, "vehicle");
  assertUniqueIds(fillUps, "fill-up");
  assertUniqueIds(expenses, "expense");
  assertUniqueIds(chargingSessions, "charging session");
  assertUniqueIds(maintenanceRecords, "maintenance record");
  const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.id));
  if (fillUps.some((fillUp) => !vehicleIds.has(fillUp.vehicleId)) ||
      expenses.some((expense) => !vehicleIds.has(expense.vehicleId)) ||
      chargingSessions.some((session) => !vehicleIds.has(session.vehicleId)) ||
      maintenanceRecords.some((record) => !vehicleIds.has(record.vehicleId))) {
    throw new Error("Saved data contains records linked to a vehicle that does not exist.");
  }
  const vehiclesById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  if (chargingSessions.some((session) => {
    const powertrain = vehiclesById.get(session.vehicleId)?.powertrain;
    return powertrain !== "plug-in-hybrid" && powertrain !== "electric";
  })) {
    throw new Error("Charging sessions are only valid for plug-in-hybrid or electric vehicles.");
  }
}
