export type ChargerType = "home" | "public" | "destination";

export interface ChargingSession {
  id: string;
  vehicleId: string;
  date: string;
  odometerKm: number;
  kWh: number;
  totalAmount: number;
  chargerType: ChargerType;
  location: string;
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

export function createChargingSession(input: Omit<ChargingSession, "id">, id: string = crypto.randomUUID()): ChargingSession {
  if (typeof input.vehicleId !== "string" || !input.vehicleId.trim() || !isValidDate(input.date) ||
      !Number.isInteger(input.odometerKm) || input.odometerKm < 0 ||
      !Number.isFinite(input.kWh) || input.kWh <= 0 ||
      !Number.isFinite(input.totalAmount) || input.totalAmount < 0 ||
      !hasCentPrecision(input.totalAmount) ||
      !["home", "public", "destination"].includes(input.chargerType) ||
      typeof input.location !== "string" || typeof input.notes !== "string") {
    throw new Error("Charging session requires a valid date, vehicle, charger type, and valid odometer, energy, and amount values.");
  }
  if (typeof id !== "string" || !id.trim()) throw new Error("Charging session ID is required.");
  return { ...input, id, vehicleId: input.vehicleId.trim(), location: input.location.trim(), notes: input.notes.trim() };
}

export function parseChargingSessionRecord(value: unknown): ChargingSession {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.vehicleId !== "string" ||
      typeof value.date !== "string" || typeof value.odometerKm !== "number" ||
      typeof value.kWh !== "number" || typeof value.totalAmount !== "number" ||
      typeof value.chargerType !== "string" || typeof value.location !== "string" ||
      (value.notes !== undefined && typeof value.notes !== "string")) {
    throw new Error("Saved data contains an invalid charging session record.");
  }
  return createChargingSession({
    vehicleId: value.vehicleId,
    date: value.date,
    odometerKm: value.odometerKm,
    kWh: value.kWh,
    totalAmount: value.totalAmount,
    chargerType: value.chargerType as ChargerType,
    location: value.location,
    notes: typeof value.notes === "string" ? value.notes : "",
  }, value.id);
}
