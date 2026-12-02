export type Powertrain = "combustion" | "hybrid" | "plug-in-hybrid" | "electric";
export type OilType = "full-synthetic" | "semi-synthetic" | "conventional" | "high-mileage" | "ev-no-engine-oil" | "other";

import { createChargingSession, type ChargingSession } from "./entities/charging";
import { createMaintenanceRecord, type MaintenanceRecord } from "./entities/maintenance";
export { createChargingSession, parseChargingSessionRecord } from "./entities/charging";
export type { ChargerType, ChargingSession } from "./entities/charging";
export { createMaintenanceRecord, parseMaintenanceRecord } from "./entities/maintenance";
export type { MaintenanceRecord } from "./entities/maintenance";
export { DEFAULT_PREFERENCES, loadPreferences, parsePreferences, resetPreferences, savePreferences, validatePreferences } from "./preferences";
export type { Preferences } from "./preferences";

export interface Vehicle {
  id: string;
  name: string;
  type: string;
  year: number;
  notes: string;
  powertrain: Powertrain;
  tcoEnabled: boolean;
  currentOdometerKm: number;
  latestMaintenanceOdometerKm: number | null;
  latestMaintenanceDate: string | null;
  oilType: OilType | null;
  maintenanceIntervalKm: number;
  createdAt: string;
}

export interface VehicleInput {
  name: string;
  type: string;
  year: number;
  notes: string;
  powertrain: Powertrain;
  tcoEnabled: boolean;
  currentOdometerKm?: number;
  latestMaintenanceOdometerKm?: number | null;
  latestMaintenanceDate?: string | null;
  oilType?: OilType | null;
  maintenanceIntervalKm?: number;
}

export interface FillUp {
  id: string;
  vehicleId: string;
  date: string;
  odometerKm: number;
  liters: number;
  totalAmount: number;
  fullTank: boolean;
  notes: string;
}

export interface FuelEconomyInterval {
  vehicleId: string;
  startFillUpId: string;
  endFillUpId: string;
  fillUpIds: string[];
  distanceKm: number;
  liters: number;
  kmPerLiter: number;
}

export interface Expense {
  id: string;
  vehicleId: string;
  date: string;
  category: string;
  amount: number;
  notes: string;
}

export const powertrainLabels: Record<Powertrain, string> = {
  combustion: "Combustion",
  hybrid: "Hybrid",
  "plug-in-hybrid": "Plug-in hybrid",
  electric: "Electric",
};

export const oilTypeLabels: Record<OilType, string> = {
  "full-synthetic": "Full synthetic",
  "semi-synthetic": "Semi-synthetic",
  conventional: "Conventional / mineral",
  "high-mileage": "High-mileage synthetic",
  "ev-no-engine-oil": "EV / no engine oil",
  other: "Other",
};

export function isPowertrain(value: unknown): value is Powertrain {
  return typeof value === "string" && Object.hasOwn(powertrainLabels, value);
}

export function isOilType(value: unknown): value is OilType {
  return typeof value === "string" && Object.hasOwn(oilTypeLabels, value);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function hasCentPrecision(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateVehicle(input: VehicleInput): string[] {
  const errors: string[] = [];
  const currentYear = new Date().getFullYear();
  if (typeof input.name !== "string" || !input.name.trim()) errors.push("Name is required.");
  if (typeof input.type !== "string" || !input.type.trim()) errors.push("Type is required.");
  if (!isPowertrain(input.powertrain)) errors.push("Powertrain is invalid.");
  if (!Number.isInteger(input.year) || input.year < 1886 || input.year > currentYear + 1) {
    errors.push(`Year must be between 1886 and ${currentYear + 1}.`);
  }
  if (typeof input.notes !== "string") errors.push("Notes must be text.");
  if (typeof input.tcoEnabled !== "boolean") errors.push("TCO preference must be valid.");
  return errors;
}

export function createVehicle(input: VehicleInput, id: string = crypto.randomUUID()): Vehicle {
  const errors = validateVehicle(input);
  if (errors.length) throw new Error(errors.join(" "));
  const currentOdometerKm = input.currentOdometerKm ?? 0;
  const latestMaintenanceOdometerKm = input.latestMaintenanceOdometerKm ?? null;
  const interval = input.maintenanceIntervalKm ?? 5000;
  if (!Number.isInteger(currentOdometerKm) || currentOdometerKm < 0 || (latestMaintenanceOdometerKm !== null && (!Number.isInteger(latestMaintenanceOdometerKm) || latestMaintenanceOdometerKm < 0))) throw new Error("Odometer values must be valid non-negative whole numbers.");
  if (latestMaintenanceOdometerKm !== null && latestMaintenanceOdometerKm > currentOdometerKm) throw new Error("Latest maintenance kilometres cannot exceed the current odometer.");
  if (!Number.isFinite(interval) || interval <= 0) throw new Error("Maintenance interval must be greater than zero.");
  if (input.latestMaintenanceDate && !isValidDate(input.latestMaintenanceDate)) throw new Error("Latest maintenance date must be a valid calendar date.");
  if (input.oilType !== undefined && input.oilType !== null && !isOilType(input.oilType)) throw new Error("Oil type is invalid.");
  if (typeof id !== "string" || !id.trim()) throw new Error("Vehicle ID is required.");
  return { ...input, id, name: input.name.trim(), type: input.type.trim(), notes: input.notes.trim(), currentOdometerKm, latestMaintenanceOdometerKm, latestMaintenanceDate: input.latestMaintenanceDate || null, oilType: input.oilType || null, maintenanceIntervalKm: interval, createdAt: new Date().toISOString() };
}

export function maintenanceStatus(vehicle: Vehicle): { nextDueKm: number | null; remainingKm: number | null; label: string } {
  if (vehicle.latestMaintenanceOdometerKm === null) return { nextDueKm: null, remainingKm: null, label: "Add latest oil service" };
  const nextDueKm = vehicle.latestMaintenanceOdometerKm + vehicle.maintenanceIntervalKm;
  const remainingKm = nextDueKm - vehicle.currentOdometerKm;
  return { nextDueKm, remainingKm, label: remainingKm <= 0 ? "Maintenance due" : `${remainingKm.toLocaleString()} km remaining` };
}

export function createFillUp(input: Omit<FillUp, "id">, id: string = crypto.randomUUID()): FillUp {
  if (typeof input.vehicleId !== "string" || !input.vehicleId.trim() || !isValidDate(input.date) ||
      !Number.isInteger(input.odometerKm) || input.odometerKm < 0 ||
      !Number.isFinite(input.liters) || input.liters <= 0 ||
      !Number.isFinite(input.totalAmount) || input.totalAmount < 0 ||
      !hasCentPrecision(input.totalAmount) ||
      typeof input.fullTank !== "boolean" || typeof input.notes !== "string") {
    throw new Error("Fill-up requires a valid date, vehicle, positive liters, and valid odometer and amount values.");
  }
  if (typeof id !== "string" || !id.trim()) throw new Error("Fill-up ID is required.");
  return { ...input, id, notes: input.notes.trim() };
}

export function createExpense(input: Omit<Expense, "id">, id: string = crypto.randomUUID()): Expense {
  if (typeof input.vehicleId !== "string" || !input.vehicleId.trim() || !isValidDate(input.date) ||
      typeof input.category !== "string" || !input.category.trim() ||
      !Number.isFinite(input.amount) || input.amount < 0 ||
      !hasCentPrecision(input.amount) ||
      typeof input.notes !== "string") {
    throw new Error("Expense requires a valid date, vehicle, category, and a valid non-negative amount.");
  }
  if (typeof id !== "string" || !id.trim()) throw new Error("Expense ID is required.");
  return { ...input, id, category: input.category.trim(), notes: input.notes.trim() };
}

export function parseVehicleRecord(value: unknown): Vehicle {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.createdAt !== "string" ||
      Number.isNaN(Date.parse(value.createdAt)) || !isPowertrain(value.powertrain) ||
      typeof value.tcoEnabled !== "boolean" || typeof value.year !== "number" ||
      typeof value.name !== "string" || typeof value.type !== "string" ||
      (value.notes !== undefined && typeof value.notes !== "string") ||
      (value.currentOdometerKm !== undefined && typeof value.currentOdometerKm !== "number") ||
      (value.latestMaintenanceOdometerKm !== undefined && value.latestMaintenanceOdometerKm !== null && typeof value.latestMaintenanceOdometerKm !== "number") ||
      (value.latestMaintenanceDate !== undefined && value.latestMaintenanceDate !== null && typeof value.latestMaintenanceDate !== "string") ||
      (value.maintenanceIntervalKm !== undefined && typeof value.maintenanceIntervalKm !== "number")) {
    throw new Error("Saved data contains an invalid vehicle record.");
  }
  const oilType = value.oilType === null || value.oilType === undefined ? null : value.oilType;
  if (oilType !== null && !isOilType(oilType)) throw new Error("Saved data contains an invalid vehicle oil type.");
  const vehicle = createVehicle({
    name: typeof value.name === "string" ? value.name : "",
    type: typeof value.type === "string" ? value.type : "",
    year: value.year,
    notes: typeof value.notes === "string" ? value.notes : "",
    powertrain: value.powertrain,
    tcoEnabled: value.tcoEnabled,
    currentOdometerKm: value.currentOdometerKm === undefined ? 0 : value.currentOdometerKm,
    latestMaintenanceOdometerKm: value.latestMaintenanceOdometerKm === undefined || value.latestMaintenanceOdometerKm === null ? null : value.latestMaintenanceOdometerKm,
    latestMaintenanceDate: typeof value.latestMaintenanceDate === "string" ? value.latestMaintenanceDate : null,
    oilType,
    maintenanceIntervalKm: value.maintenanceIntervalKm === undefined ? 5000 : value.maintenanceIntervalKm,
  }, value.id);
  return { ...vehicle, createdAt: value.createdAt };
}

export function parseFillUpRecord(value: unknown): FillUp {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.vehicleId !== "string" ||
      typeof value.date !== "string" || typeof value.odometerKm !== "number" ||
      typeof value.liters !== "number" || typeof value.totalAmount !== "number" ||
      typeof value.fullTank !== "boolean" || (value.notes !== undefined && typeof value.notes !== "string")) {
    throw new Error("Saved data contains an invalid fill-up record.");
  }
  return createFillUp({
    vehicleId: value.vehicleId,
    date: value.date,
    odometerKm: value.odometerKm,
    liters: value.liters,
    totalAmount: value.totalAmount,
    fullTank: value.fullTank,
    notes: typeof value.notes === "string" ? value.notes : "",
  }, value.id);
}

export function parseExpenseRecord(value: unknown): Expense {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.vehicleId !== "string" ||
      typeof value.date !== "string" || typeof value.category !== "string" ||
      typeof value.amount !== "number" || (value.notes !== undefined && typeof value.notes !== "string")) {
    throw new Error("Saved data contains an invalid expense record.");
  }
  return createExpense({
    vehicleId: value.vehicleId,
    date: value.date,
    category: value.category,
    amount: value.amount,
    notes: typeof value.notes === "string" ? value.notes : "",
  }, value.id);
}

export function totalCost(fillUps: FillUp[], expenses: Expense[]): number {
  const cents = [...fillUps.map((item) => item.totalAmount), ...expenses.map((item) => item.amount)]
    .reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  return cents / 100;
}

export function completedFuelIntervals(fillUps: FillUp[], vehicleId?: string): FuelEconomyInterval[] {
  const grouped = new Map<string, FillUp[]>();
  for (const fillUp of fillUps) {
    if (vehicleId && fillUp.vehicleId !== vehicleId) continue;
    const records = grouped.get(fillUp.vehicleId) ?? [];
    records.push(fillUp);
    grouped.set(fillUp.vehicleId, records);
  }
  const intervals: FuelEconomyInterval[] = [];
  for (const records of grouped.values()) {
    records.sort((a, b) => a.date.localeCompare(b.date) || a.odometerKm - b.odometerKm);
    // Without timestamps, tied fills at a full-tank boundary can alter either adjacent interval.
    const ambiguouslyOrdered = new Set<FillUp>();
    for (let start = 0; start < records.length;) {
      let end = start + 1;
      let hasFullTank = records[start].fullTank;
      while (end < records.length
        && records[end].date === records[start].date
        && records[end].odometerKm === records[start].odometerKm) {
        hasFullTank ||= records[end].fullTank;
        end += 1;
      }
      if (hasFullTank && end - start > 1) {
        for (let index = start; index < end; index += 1) ambiguouslyOrdered.add(records[index]);
      }
      start = end;
    }
    let previousFull: FillUp | null = null;
    let litersSinceFull = 0;
    let fillUpIds: string[] = [];
    let ambiguousCarry = false;
    for (const record of records) {
      if (!previousFull) {
        if (record.fullTank) {
          previousFull = record;
          fillUpIds = [record.id];
        }
        if (ambiguouslyOrdered.has(record)) ambiguousCarry = true;
        continue;
      }
      litersSinceFull += record.liters;
      fillUpIds.push(record.id);
      if (!record.fullTank) {
        if (ambiguouslyOrdered.has(record)) ambiguousCarry = true;
        continue;
      }
      const intervalDistance = record.odometerKm - previousFull.odometerKm;
      const ambiguousBoundary = ambiguouslyOrdered.has(record);
      if (!ambiguousCarry && !ambiguousBoundary && intervalDistance > 0 && litersSinceFull > 0) {
        intervals.push({
          vehicleId: record.vehicleId,
          startFillUpId: previousFull.id,
          endFillUpId: record.id,
          fillUpIds: [...fillUpIds],
          distanceKm: intervalDistance,
          liters: litersSinceFull,
          kmPerLiter: intervalDistance / litersSinceFull,
        });
      }
      previousFull = record;
      litersSinceFull = 0;
      fillUpIds = [record.id];
      ambiguousCarry = ambiguousBoundary;
    }
  }
  return intervals;
}

function fullTankTotals(fillUps: FillUp[], vehicleId?: string): { distanceKm: number; liters: number } {
  return completedFuelIntervals(fillUps, vehicleId).reduce((totals, interval) => ({
    distanceKm: totals.distanceKm + interval.distanceKm,
    liters: totals.liters + interval.liters,
  }), { distanceKm: 0, liters: 0 });
}

export function averageConsumption(fillUps: FillUp[], vehicleId?: string): number | null {
  const { distanceKm, liters } = fullTankTotals(fillUps, vehicleId);
  return distanceKm > 0 && liters > 0 ? (liters / distanceKm) * 100 : null;
}

export function currentOdometerKm(vehicle: Vehicle, fillUps: FillUp[], chargingSessions: ChargingSession[] = []): number {
  return Math.max(
    vehicle.currentOdometerKm,
    ...fillUps.filter((item) => item.vehicleId === vehicle.id).map((item) => item.odometerKm),
    ...chargingSessions.filter((item) => item.vehicleId === vehicle.id).map((item) => item.odometerKm),
  );
}

export function syncVehicleOdometers(vehicles: Vehicle[], fillUps: FillUp[], chargingSessions: ChargingSession[] = []): Vehicle[] {
  return vehicles.map((vehicle) => {
    const current = currentOdometerKm(vehicle, fillUps, chargingSessions);
    return current === vehicle.currentOdometerKm ? vehicle : { ...vehicle, currentOdometerKm: current };
  });
}

export function lifetimeMetrics(fillUps: FillUp[], vehicleId?: string): { distanceKm: number; liters: number; kmPerLiter: number | null } {
  const { distanceKm, liters } = fullTankTotals(fillUps, vehicleId);
  return { distanceKm, liters, kmPerLiter: distanceKm > 0 && liters > 0 ? distanceKm / liters : null };
}

export function costsForMonth(fillUps: FillUp[], expenses: Expense[], month: string): number {
  if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5)) < 1 || Number(month.slice(5)) > 12) {
    throw new Error("Month must use the YYYY-MM format.");
  }
  const cents = [
    ...fillUps.filter((item) => item.date.startsWith(`${month}-`)).map((item) => item.totalAmount),
    ...expenses.filter((item) => item.date.startsWith(`${month}-`)).map((item) => item.amount),
  ].reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  return cents / 100;
}

const fillUpHeaders = ["id", "vehicleId", "date", "odometerKm", "liters", "totalAmount", "fullTank", "notes"];
const expenseHeaders = ["id", "vehicleId", "date", "category", "amount", "notes"];

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (quoted) {
      if (character === '"' && csv[index + 1] === '"') { cell += '"'; index += 1; }
      else if (character === '"') { quoted = false; closedQuote = true; }
      else cell += character;
    } else if (character === '"') {
      if (cell.length !== 0 || closedQuote) throw new Error("CSV contains an unexpected quote.");
      quoted = true;
    } else if (character === "," || character === "\r" || character === "\n") {
      current.push(cell);
      cell = "";
      closedQuote = false;
      if (character === "\r" || character === "\n") {
        if (character === "\r" && csv[index + 1] === "\n") index += 1;
        if (current.some((value) => value !== "")) rows.push(current);
        current = [];
      }
    } else {
      if (closedQuote) throw new Error("CSV contains unexpected content after a quoted value.");
      cell += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted value.");
  if (cell.length || current.length) {
    current.push(cell);
    if (current.some((value) => value !== "")) rows.push(current);
  }
  return rows;
}

function decodeCsvText(value: string): string {
  return value.replace(/^'(?=[=+\-@])/, "");
}

function assertUniqueImportIds<T extends { id: string }>(records: T[], label: string): void {
  const ids = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) throw new Error(`CSV contains duplicate ${label} IDs.`);
    ids.add(record.id);
  }
}

function recordsToCsv<T>(headers: string[], records: T[], read: (record: T, header: string) => string | number | boolean | null): string {
  return [headers.join(","), ...records.map((record) => headers.map((header) => encodeCsvCell(read(record, header))).join(","))].join("\r\n");
}

export function fillUpsToCsv(fillUps: FillUp[]): string {
  return recordsToCsv(fillUpHeaders, fillUps, (record, header) => record[header as keyof FillUp]);
}

export function expensesToCsv(expenses: Expense[]): string {
  return recordsToCsv(expenseHeaders, expenses, (record, header) => record[header as keyof Expense]);
}

export function fillUpsFromCsv(csv: string): FillUp[] {
  const rows = parseCsvRows(csv);
  const headers = rows.shift();
  if (!headers || headers.join(",") !== fillUpHeaders.join(",")) throw new Error("CSV headers do not match the My Fuel fill-up format.");
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV contains a row with an unexpected number of columns.");
  const records = rows.map(([rawId, rawVehicleId, date, odometerKm, liters, totalAmount, fullTank, notes]) => {
    const id = decodeCsvText(rawId);
    const vehicleId = decodeCsvText(rawVehicleId);
    if (!id || !vehicleId || !["true", "false"].includes(fullTank)) throw new Error("CSV contains an invalid fill-up.");
    return createFillUp({ vehicleId, date, odometerKm: Number(odometerKm), liters: Number(liters), totalAmount: Number(totalAmount), fullTank: fullTank === "true", notes: decodeCsvText(notes) }, id);
  });
  assertUniqueImportIds(records, "fill-up");
  return records;
}

export function expensesFromCsv(csv: string): Expense[] {
  const rows = parseCsvRows(csv);
  const headers = rows.shift();
  if (!headers || headers.join(",") !== expenseHeaders.join(",")) throw new Error("CSV headers do not match the My Fuel expense format.");
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV contains a row with an unexpected number of columns.");
  const records = rows.map(([rawId, rawVehicleId, date, category, amount, notes]) => {
    const id = decodeCsvText(rawId);
    const vehicleId = decodeCsvText(rawVehicleId);
    if (!id || !vehicleId) throw new Error("CSV contains an invalid expense.");
    return createExpense({ vehicleId, date, category: decodeCsvText(category), amount: Number(amount), notes: decodeCsvText(notes) }, id);
  });
  assertUniqueImportIds(records, "expense");
  return records;
}

export function chargingSessionsToCsv(chargingSessions: ChargingSession[]): string {
  const headers = ["id", "vehicleId", "date", "odometerKm", "kWh", "totalAmount", "chargerType", "location", "notes"];
  return [headers.join(","), ...chargingSessions.map((record) => headers.map((header) => encodeCsvCell(record[header as keyof ChargingSession])).join(","))].join("\r\n");
}

export function chargingSessionsFromCsv(csv: string): ChargingSession[] {
  const rows = parseCsvRows(csv);
  const headers = rows.shift();
  const expected = ["id", "vehicleId", "date", "odometerKm", "kWh", "totalAmount", "chargerType", "location", "notes"];
  if (!headers || headers.join(",") !== expected.join(",")) throw new Error("CSV headers do not match the My Fuel charging-session format.");
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV contains a row with an unexpected number of columns.");
  const records = rows.map(([rawId, rawVehicleId, date, odometerKm, kWh, totalAmount, chargerType, location, notes]) => {
    const id = decodeCsvText(rawId);
    const vehicleId = decodeCsvText(rawVehicleId);
    if (!id || !vehicleId) throw new Error("CSV contains an invalid charging session.");
    return createChargingSession({
      vehicleId,
      date,
      odometerKm: Number(odometerKm),
      kWh: Number(kWh),
      totalAmount: Number(totalAmount),
      chargerType: chargerType as ChargingSession["chargerType"],
      location: decodeCsvText(location),
      notes: decodeCsvText(notes),
    }, id);
  });
  assertUniqueImportIds(records, "charging session");
  return records;
}

export function maintenanceRecordsToCsv(maintenanceRecords: MaintenanceRecord[]): string {
  const headers = ["id", "vehicleId", "date", "odometerKm", "category", "cost", "provider", "notes"];
  return [headers.join(","), ...maintenanceRecords.map((record) => headers.map((header) => encodeCsvCell(record[header as keyof MaintenanceRecord])).join(","))].join("\r\n");
}

export function maintenanceRecordsFromCsv(csv: string): MaintenanceRecord[] {
  const rows = parseCsvRows(csv);
  const headers = rows.shift();
  const expected = ["id", "vehicleId", "date", "odometerKm", "category", "cost", "provider", "notes"];
  if (!headers || headers.join(",") !== expected.join(",")) throw new Error("CSV headers do not match the My Fuel maintenance-record format.");
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV contains a row with an unexpected number of columns.");
  const records = rows.map(([rawId, rawVehicleId, date, odometerKm, category, cost, provider, notes]) => {
    const id = decodeCsvText(rawId);
    const vehicleId = decodeCsvText(rawVehicleId);
    if (!id || !vehicleId) throw new Error("CSV contains an invalid maintenance record.");
    return createMaintenanceRecord({
      vehicleId,
      date,
      odometerKm: Number(odometerKm),
      category: decodeCsvText(category),
      cost: Number(cost),
      provider: decodeCsvText(provider),
      notes: decodeCsvText(notes),
    }, id);
  });
  assertUniqueImportIds(records, "maintenance record");
  return records;
}

export function encodeCsvCell(value: string | number | boolean | null): string {
  const text = typeof value === "string" && /^[=+\-@]/.test(value) ? `'${value}` : value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function vehiclesToCsv(vehicles: Vehicle[]): string {
  const headers = ["id", "name", "type", "year", "notes", "powertrain", "tcoEnabled", "createdAt"];
  return [headers.join(","), ...vehicles.map((v) => headers.map((header) => encodeCsvCell(v[header as keyof Vehicle])).join(","))].join("\r\n");
}

export function vehiclesFromCsv(csv: string): Vehicle[] {
  const rows = parseCsvRows(csv);
  const headers = rows.shift();
  if (!headers || headers.join(",") !== "id,name,type,year,notes,powertrain,tcoEnabled,createdAt") throw new Error("CSV headers do not match the My Fuel vehicle format.");
  if (rows.some((row) => row.length !== headers.length)) throw new Error("CSV contains a row with an unexpected number of columns.");
  const records = rows.map((row) => {
    const [rawId, name, type, year, notes, powertrain, tcoEnabled, createdAt] = row;
    const id = decodeCsvText(rawId);
    if (!id || !createdAt || Number.isNaN(Date.parse(createdAt)) || !isPowertrain(powertrain) || !["true", "false"].includes(tcoEnabled)) throw new Error("CSV contains an invalid vehicle record.");
    const input: VehicleInput = { name: decodeCsvText(name), type: decodeCsvText(type), year: Number(year), notes: decodeCsvText(notes), powertrain, tcoEnabled: tcoEnabled === "true" };
    const vehicle = createVehicle(input, id);
    return { ...vehicle, createdAt };
  });
  assertUniqueImportIds(records, "vehicle");
  return records;
}
