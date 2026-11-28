export interface Preferences {
  theme: "system" | "light" | "dark";
  distanceUnit: "km" | "mi";
  volumeUnit: "l" | "gal";
  efficiencyUnit: "l100km" | "kmL" | "mpg";
  energyUnit: "kwh100km" | "miKwh";
  currency: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  distanceUnit: "km",
  volumeUnit: "l",
  efficiencyUnit: "l100km",
  energyUnit: "kwh100km",
  currency: "PHP",
};

const STORAGE_KEY = "my-fuel:preferences:v1";
const supportedCurrencies = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("currency");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value) &&
    (!supportedCurrencies || supportedCurrencies.includes(value));
}

export function validatePreferences(value: unknown): string[] {
  if (!isRecord(value)) return ["Preferences must be an object."];
  const errors: string[] = [];
  if (!["system", "light", "dark"].includes(String(value.theme))) errors.push("Theme is invalid.");
  if (!["km", "mi"].includes(String(value.distanceUnit))) errors.push("Distance unit is invalid.");
  if (!["l", "gal"].includes(String(value.volumeUnit))) errors.push("Volume unit is invalid.");
  if (!["l100km", "kmL", "mpg"].includes(String(value.efficiencyUnit))) errors.push("Efficiency unit is invalid.");
  if (!["kwh100km", "miKwh"].includes(String(value.energyUnit))) errors.push("Energy unit is invalid.");
  if (!isCurrencyCode(value.currency)) {
    errors.push("Currency must be a three-letter ISO 4217 code.");
  }
  return errors;
}

export function parsePreferences(value: unknown): Preferences {
  const errors = validatePreferences(value);
  if (errors.length) throw new Error(errors.join(" "));
  return { ...(value as Preferences) };
}

export function loadPreferences(storage?: Pick<Storage, "getItem">): Preferences {
  try {
    const raw = (storage ?? globalThis.localStorage).getItem(STORAGE_KEY);
    if (raw === null) return { ...DEFAULT_PREFERENCES };
    return parsePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(preferences: Preferences, storage?: Pick<Storage, "setItem">): Preferences {
  const parsed = parsePreferences(preferences);
  (storage ?? globalThis.localStorage).setItem(STORAGE_KEY, JSON.stringify(parsed));
  return parsed;
}

export function resetPreferences(storage?: Pick<Storage, "removeItem">): Preferences {
  (storage ?? globalThis.localStorage).removeItem(STORAGE_KEY);
  return { ...DEFAULT_PREFERENCES };
}
