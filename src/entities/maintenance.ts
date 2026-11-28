export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  date: string;
  odometerKm: number;
  category: string;
  cost: number;
  provider: string;
  notes: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function hasCentPrecision(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

export function createMaintenanceRecord(input: Omit<MaintenanceRecord, "id">, id: string = crypto.randomUUID()): MaintenanceRecord {
  if (typeof input.vehicleId !== "string" || !input.vehicleId.trim() || !isValidDate(input.date) ||
      !Number.isInteger(input.odometerKm) || input.odometerKm < 0 ||
      typeof input.category !== "string" || !input.category.trim() ||
      !Number.isFinite(input.cost) || input.cost < 0 ||
      !hasCentPrecision(input.cost) ||
      typeof input.provider !== "string" || typeof input.notes !== "string") {
    throw new Error("Maintenance record requires a valid date, vehicle, category, and valid odometer and non-negative cost values.");
  }
  if (typeof id !== "string" || !id.trim()) throw new Error("Maintenance record ID is required.");
  return { ...input, id, vehicleId: input.vehicleId.trim(), category: input.category.trim(), provider: input.provider.trim(), notes: input.notes.trim() };
}

export function parseMaintenanceRecord(value: unknown): MaintenanceRecord {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.vehicleId !== "string" ||
      typeof value.date !== "string" || typeof value.odometerKm !== "number" ||
      typeof value.category !== "string" || typeof value.cost !== "number" ||
      typeof value.provider !== "string" ||
      (value.notes !== undefined && typeof value.notes !== "string")) {
    throw new Error("Saved data contains an invalid maintenance record.");
  }
  return createMaintenanceRecord({
    vehicleId: value.vehicleId,
    date: value.date,
    odometerKm: value.odometerKm,
    category: value.category,
    cost: value.cost,
    provider: value.provider,
    notes: typeof value.notes === "string" ? value.notes : "",
  }, value.id);
}
