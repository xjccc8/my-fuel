import { parseExpenseRecord, parseFillUpRecord, parseVehicleRecord, type Expense, type FillUp, type Vehicle } from "./core";
import { validateLocalData, type LocalData } from "./backup";
import { deleteSnapshot, readSnapshot, writeSnapshot } from "./persistence/indexeddb";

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

export async function loadDatabase(): Promise<LocalData> {
  const snapshot = await readSnapshot();
  if (snapshot.exists) {
    const value = snapshot.value;
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        !Array.isArray((value as Record<string, unknown>).vehicles) ||
        !Array.isArray((value as Record<string, unknown>).fillUps) ||
        !Array.isArray((value as Record<string, unknown>).expenses)) {
      throw new Error("Saved local data is incomplete. Exported backups are not affected.");
    }
    const stored = value as { vehicles: unknown[]; fillUps: unknown[]; expenses: unknown[] };
    const data = {
      vehicles: stored.vehicles.map(parseVehicleRecord),
      fillUps: stored.fillUps.map(parseFillUpRecord),
      expenses: stored.expenses.map(parseExpenseRecord),
    };
    validateLocalData(data);
    return data;
  }

  const data: LocalData = {
    vehicles: parseList(localStorage.getItem(LEGACY_KEYS.vehicles), "vehicle", parseVehicleRecord),
    fillUps: parseList(localStorage.getItem(LEGACY_KEYS.fillUps), "fill-up", parseFillUpRecord),
    expenses: parseList(localStorage.getItem(LEGACY_KEYS.expenses), "expense", parseExpenseRecord),
  };
  validateLocalData(data);
  if (Object.values(LEGACY_KEYS).some((key) => localStorage.getItem(key) !== null)) {
    await saveDatabase(data);
    for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
  }
  return data;
}

export async function saveDatabase(data: LocalData): Promise<void> {
  validateLocalData(data);
  await writeSnapshot(data);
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
  await saveDatabase({ vehicles: [], fillUps: [], expenses: [] });
  for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key);
}

export const loadFillUps = async (): Promise<FillUp[]> => (await loadDatabase()).fillUps;
export const saveFillUps = async (items: FillUp[]): Promise<void> => { await saveDatabase({ ...(await loadDatabase()), fillUps: items }); };
export const loadExpenses = async (): Promise<Expense[]> => (await loadDatabase()).expenses;
export const saveExpenses = async (items: Expense[]): Promise<void> => { await saveDatabase({ ...(await loadDatabase()), expenses: items }); };
