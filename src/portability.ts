import { parseBackup, validateLocalData, type LocalData } from "./backup";
import { syncVehicleOdometers } from "./core";

export interface ImportPreview {
  validCount: number;
  replacementCount: number;
  skippedCount: number;
  invalidCount: number;
  errors: string[];
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function invalidPreview(error: string): ImportPreview {
  return { validCount: 0, replacementCount: 0, skippedCount: 0, invalidCount: 1, errors: [error] };
}

function countReplacements<T extends { id: string }>(current: T[], imported: T[]): number {
  const currentIds = new Set(current.map((record) => record.id));
  return imported.filter((record) => currentIds.has(record.id)).length;
}

export function previewJsonBackup(text: string, current: LocalData): ImportPreview {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    return invalidPreview("Backup file is too large.");
  }
  let imported: LocalData;
  try {
    imported = parseBackup(text);
  } catch (error) {
    return invalidPreview(error instanceof Error ? error.message : "The backup could not be imported.");
  }
  const hasExistingAmounts = current.fillUps.length > 0 || current.expenses.length > 0 ||
    current.chargingSessions.length > 0 || current.maintenanceRecords.length > 0;
  if (hasExistingAmounts && imported.currency !== current.currency) {
    return invalidPreview("This backup uses a different currency. Match the database currency before importing to avoid mixing amounts.");
  }
  try {
    validateLocalData(imported);
  } catch (error) {
    return invalidPreview(error instanceof Error ? error.message : "The backup contains invalid data.");
  }

  const replacementCount =
    countReplacements(current.vehicles, imported.vehicles) +
    countReplacements(current.fillUps, imported.fillUps) +
    countReplacements(current.expenses, imported.expenses) +
    countReplacements(current.chargingSessions, imported.chargingSessions) +
    countReplacements(current.maintenanceRecords, imported.maintenanceRecords);
  const validCount =
    imported.vehicles.length + imported.fillUps.length + imported.expenses.length +
    imported.chargingSessions.length + imported.maintenanceRecords.length;
  return { validCount, replacementCount, skippedCount: 0, invalidCount: 0, errors: [] };
}

export function mergeImportedData(current: LocalData, imported: LocalData): LocalData {
  const hasExistingAmounts = current.fillUps.length > 0 || current.expenses.length > 0 ||
    current.chargingSessions.length > 0 || current.maintenanceRecords.length > 0;
  if (hasExistingAmounts && imported.currency !== current.currency) {
    throw new Error("This backup uses a different currency. Match the database currency before importing to avoid mixing amounts.");
  }
  validateLocalData(imported);
  const fillUps = [...imported.fillUps, ...current.fillUps.filter((existing) => !imported.fillUps.some((item) => item.id === existing.id))];
  const expenses = [...imported.expenses, ...current.expenses.filter((existing) => !imported.expenses.some((item) => item.id === existing.id))];
  const chargingSessions = [...imported.chargingSessions, ...current.chargingSessions.filter((existing) => !imported.chargingSessions.some((item) => item.id === existing.id))];
  const maintenanceRecords = [...imported.maintenanceRecords, ...current.maintenanceRecords.filter((existing) => !imported.maintenanceRecords.some((item) => item.id === existing.id))];
  const vehicles = syncVehicleOdometers(
    [...imported.vehicles, ...current.vehicles.filter((existing) => !imported.vehicles.some((item) => item.id === existing.id))],
    fillUps,
  );
  const merged: LocalData = {
    vehicles, fillUps, expenses, chargingSessions, maintenanceRecords,
    currency: hasExistingAmounts ? current.currency : imported.currency,
  };
  validateLocalData(merged);
  return merged;
}
