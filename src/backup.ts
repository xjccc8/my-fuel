import { parseExpenseRecord, parseFillUpRecord, parseVehicleRecord, type Expense, type FillUp, type Vehicle } from "./core";

export interface LocalData {
  vehicles: Vehicle[];
  fillUps: FillUp[];
  expenses: Expense[];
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
  if (!Array.isArray(vehicles) || !Array.isArray(fillUps) || !Array.isArray(expenses)) {
    throw new Error("Backup must contain vehicle, fill-up, and expense lists.");
  }
  const data = {
    vehicles: vehicles.map(parseVehicleRecord),
    fillUps: fillUps.map(parseFillUpRecord),
    expenses: expenses.map(parseExpenseRecord),
  };
  validateLocalData(data);
  return data;
}

export function validateLocalData(data: LocalData): void {
  const vehicles = data.vehicles.map(parseVehicleRecord);
  const fillUps = data.fillUps.map(parseFillUpRecord);
  const expenses = data.expenses.map(parseExpenseRecord);
  assertUniqueIds(vehicles, "vehicle");
  assertUniqueIds(fillUps, "fill-up");
  assertUniqueIds(expenses, "expense");
  const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.id));
  if (fillUps.some((fillUp) => !vehicleIds.has(fillUp.vehicleId)) ||
      expenses.some((expense) => !vehicleIds.has(expense.vehicleId))) {
    throw new Error("Saved data contains records linked to a vehicle that does not exist.");
  }
}
