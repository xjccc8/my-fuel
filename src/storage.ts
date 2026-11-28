import { parseExpenseRecord, parseFillUpRecord, parseVehicleRecord, parseChargingSessionRecord, parseMaintenanceRecord, type ChargingSession, type Expense, type FillUp, type MaintenanceRecord, type Vehicle } from "./core";
import { validateLocalData, type LocalData } from "./backup";
import { DEFAULT_PREFERENCES, isCurrencyCode } from "./preferences";
import { deleteSnapshot, readSnapshot, writeSnapshot } from "./persistence/indexeddb";

const LEGACY_KEYS = {
  vehicles: "my-fuel:vehicles:v1",
  fillUps: "my-fuel:fill-ups:v1",
  expenses: "my-fuel:expenses:v1",
  chargingSessions: "my-fuel:charging-sessions:v1",
  maintenanceRecords: "my-fuel:maintenance-records:v1",
} as const;

export interface LoadedDatabase {
  data: LocalData;
  revision: number;
}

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

export async function loadDatabaseSnapshot(currencyFallback = DEFAULT_PREFERENCES.currency): Promise<LoadedDatabase> {
  if (!isCurrencyCode(currencyFallback)) currencyFallback = DEFAULT_PREFERENCES.currency;
  const snapshot = await readSnapshot();
  if (snapshot.exists) {
    const value = snapshot.value;
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        !Array.isArray((value as Record<string, unknown>).vehicles) ||
        !Array.isArray((value as Record<string, unknown>).fillUps) ||
        !Array.isArray((value as Record<string, unknown>).expenses) ||
        ((value as Record<string, unknown>).chargingSessions !== undefined && !Array.isArray((value as Record<string, unknown>).chargingSessions)) ||
        ((value as Record<string, unknown>).maintenanceRecords !== undefined && !Array.isArray((value as Record<string, unknown>).maintenanceRecords))) {
      throw new Error("Saved local data is incomplete. Exported backups are not affected.");
    }
    const stored = value as { vehicles: unknown[]; fillUps: unknown[]; expenses: unknown[]; chargingSessions?: unknown[]; maintenanceRecords?: unknown[]; currency?: unknown };
    const needsCurrencyMigration = stored.currency === undefined;
    const currency = needsCurrencyMigration ? currencyFallback : stored.currency;
    if (!isCurrencyCode(currency)) throw new Error("Saved database currency is invalid.");
    const data = {
      vehicles: stored.vehicles.map(parseVehicleRecord),
      fillUps: stored.fillUps.map(parseFillUpRecord),
      expenses: stored.expenses.map(parseExpenseRecord),
      chargingSessions: (stored.chargingSessions ?? []).map(parseChargingSessionRecord),
      maintenanceRecords: (stored.maintenanceRecords ?? []).map(parseMaintenanceRecord),
      currency,
    };
    validateLocalData(data);
    const revision = needsCurrencyMigration ? await writeSnapshot(data, snapshot.revision) : snapshot.revision;
    return { data, revision };
  }

  const data: LocalData = {
    vehicles: parseList(localStorage.getItem(LEGACY_KEYS.vehicles), "vehicle", parseVehicleRecord),
    fillUps: parseList(localStorage.getItem(LEGACY_KEYS.fillUps), "fill-up", parseFillUpRecord),
    expenses: parseList(localStorage.getItem(LEGACY_KEYS.expenses), "expense", parseExpenseRecord),
    chargingSessions: parseList(localStorage.getItem(LEGACY_KEYS.chargingSessions), "charging session", parseChargingSessionRecord),
    maintenanceRecords: parseList(localStorage.getItem(LEGACY_KEYS.maintenanceRecords), "maintenance record", parseMaintenanceRecord),
    currency: currencyFallback,
  };
  validateLocalData(data);
  let revision = snapshot.revision;
  if (Object.values(LEGACY_KEYS).some((key) => localStorage.getItem(key) !== null)) {
    revision = await saveDatabase(data, snapshot.revision);
    for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
  }
  return { data, revision };
}

export async function loadDatabase(currencyFallback = DEFAULT_PREFERENCES.currency): Promise<LocalData> {
  return (await loadDatabaseSnapshot(currencyFallback)).data;
}

export async function saveDatabase(data: LocalData, expectedRevision?: number): Promise<number> {
  validateLocalData(data);
  return writeSnapshot(data, expectedRevision);
}

export async function clearDatabase(): Promise<void> {
  await deleteSnapshot();
}

export async function loadVehicles(): Promise<Vehicle[]> {
  return (await loadDatabase()).vehicles;
}

export async function saveVehicles(vehicles: Vehicle[]): Promise<void> {
  await saveDatabase({ ...(await loadDatabase()), vehicles });
}

export async function clearVehicles(): Promise<void> {
  const data = await loadDatabase();
  await saveDatabase({ ...data, vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [] });
  for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
}

export const loadFillUps = async (): Promise<FillUp[]> => (await loadDatabase()).fillUps;
export const saveFillUps = async (items: FillUp[]): Promise<void> => { await saveDatabase({ ...(await loadDatabase()), fillUps: items }); };
export const loadExpenses = async (): Promise<Expense[]> => (await loadDatabase()).expenses;
export const saveExpenses = async (items: Expense[]): Promise<void> => { await saveDatabase({ ...(await loadDatabase()), expenses: items }); };
