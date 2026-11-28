import { parseExpenseRecord, parseFillUpRecord, parseVehicleRecord, type Expense, type FillUp, type Vehicle } from "./core";
import { validateLocalData, type LocalData } from "./backup";

const DATABASE_KEY = "my-fuel:database:v1";
const LEGACY_KEYS = {
  vehicles: "my-fuel:vehicles:v1",
  fillUps: "my-fuel:fill-ups:v1",
  expenses: "my-fuel:expenses:v1",
} as const;

function parseList<T>(raw: string | null, label: string, parse: (value: unknown) => T): T[] {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error(`Saved ${label} data is not valid JSON. Exported backups are not affected.`);
  }
  if (!Array.isArray(value)) throw new Error(`Saved ${label} data has an invalid format. Exported backups are not affected.`);
  return value.map(parse);
}

function parseDatabase(raw: string): LocalData {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved local data is not valid JSON. Exported backups are not affected.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Saved local data has an invalid format. Exported backups are not affected.");
  }
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.vehicles) || !Array.isArray(data.fillUps) || !Array.isArray(data.expenses)) {
    throw new Error("Saved local data is incomplete. Exported backups are not affected.");
  }
  const parsed = {
    vehicles: data.vehicles.map(parseVehicleRecord),
    fillUps: data.fillUps.map(parseFillUpRecord),
    expenses: data.expenses.map(parseExpenseRecord),
  };
  validateLocalData(parsed);
  return parsed;
}

export function loadDatabase(): LocalData {
  const raw = localStorage.getItem(DATABASE_KEY);
  if (raw !== null) return parseDatabase(raw);

  const data = {
    vehicles: parseList(localStorage.getItem(LEGACY_KEYS.vehicles), "vehicle", parseVehicleRecord),
    fillUps: parseList(localStorage.getItem(LEGACY_KEYS.fillUps), "fill-up", parseFillUpRecord),
    expenses: parseList(localStorage.getItem(LEGACY_KEYS.expenses), "expense", parseExpenseRecord),
  };
  validateLocalData(data);
  if (Object.values(LEGACY_KEYS).some((key) => localStorage.getItem(key) !== null)) {
    saveDatabase(data);
    for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
  }
  return data;
}

export function saveDatabase(data: LocalData): void {
  validateLocalData(data);
  localStorage.setItem(DATABASE_KEY, JSON.stringify(data));
}

export function loadVehicles(): Vehicle[] {
  return loadDatabase().vehicles;
}

export function saveVehicles(vehicles: Vehicle[]): void {
  saveDatabase({ ...loadDatabase(), vehicles });
}

export function clearVehicles(): void {
  saveDatabase({ vehicles: [], fillUps: [], expenses: [] });
  for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
}

export const loadFillUps = (): FillUp[] => loadDatabase().fillUps;
export const saveFillUps = (items: FillUp[]): void => { saveDatabase({ ...loadDatabase(), fillUps: items }); };
export const loadExpenses = (): Expense[] => loadDatabase().expenses;
export const saveExpenses = (items: Expense[]): void => { saveDatabase({ ...loadDatabase(), expenses: items }); };
