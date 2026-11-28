import type { LocalData } from "./backup";
import { isCurrencyCode, type Preferences } from "./preferences";

const KM_PER_MILE = 1.609344;
const LITERS_PER_US_GALLON = 3.785411784;
const MPG_CONSTANT = 235.214583;

export interface MonthlyTotal {
  month: string;
  total: number | null;
}

export interface CategorySpend {
  category: string;
  total: number | null;
}

export interface VehicleComparison {
  vehicleId: string;
  vehicleName: string;
  distanceKm: number | null;
  totalCost: number | null;
  fuelEfficiencyL100Km: number | null;
  energyEfficiencyKwhPer100Km: number | null;
  costPerKm: number | null;
  tcoEnabled: boolean;
}

export interface AnalyticsSummary {
  totalCost: number | null;
  currentMonthCost: number | null;
  monthlyTrend: MonthlyTotal[];
  categorySpend: CategorySpend[];
  vehicleComparison: VehicleComparison[];
  distanceKm: number | null;
  fuelEfficiencyL100Km: number | null;
  energyEfficiencyKwhPer100Km: number | null;
  costPerKm: number | null;
  tcoEstimate: number | null;
  currencyNotice: string | null;
}

export function convertDistance(km: number, unit: Preferences["distanceUnit"]): number {
  return unit === "mi" ? km / KM_PER_MILE : km;
}

export function convertVolume(liters: number, unit: Preferences["volumeUnit"]): number {
  return unit === "gal" ? liters / LITERS_PER_US_GALLON : liters;
}

export function convertEfficiency(l100km: number, unit: Preferences["efficiencyUnit"]): number {
  if (l100km <= 0) return 0;
  if (unit === "kmL") return 100 / l100km;
  if (unit === "mpg") return MPG_CONSTANT / l100km;
  return l100km;
}

export function convertEnergyEfficiency(kwh100km: number, unit: Preferences["energyUnit"]): number {
  if (kwh100km <= 0) return 0;
  return unit === "miKwh" ? (100 / KM_PER_MILE) / kwh100km : kwh100km;
}

interface IntervalTotals {
  distanceKm: number;
  quantity: number;
}

function fuelIntervals(records: LocalData["fillUps"], vehicleId?: string): IntervalTotals {
  const grouped = new Map<string, LocalData["fillUps"]>();
  for (const record of records) {
    if (vehicleId && record.vehicleId !== vehicleId) continue;
    const group = grouped.get(record.vehicleId) ?? [];
    group.push(record);
    grouped.set(record.vehicleId, group);
  }
  const totals = { distanceKm: 0, quantity: 0 };
  for (const group of grouped.values()) {
    group.sort((a, b) => a.date.localeCompare(b.date) || a.odometerKm - b.odometerKm);
    let previousFull: (typeof group)[number] | null = null;
    let liters = 0;
    for (const record of group) {
      if (!previousFull) {
        if (record.fullTank) previousFull = record;
        continue;
      }
      liters += record.liters;
      if (!record.fullTank) continue;
      const distance = record.odometerKm - previousFull.odometerKm;
      if (distance > 0 && liters > 0) {
        totals.distanceKm += distance;
        totals.quantity += liters;
      }
      previousFull = record;
      liters = 0;
    }
  }
  return totals;
}

function chargingIntervals(records: LocalData["chargingSessions"], vehicleId?: string): IntervalTotals {
  const grouped = new Map<string, LocalData["chargingSessions"]>();
  for (const record of records) {
    if (vehicleId && record.vehicleId !== vehicleId) continue;
    const group = grouped.get(record.vehicleId) ?? [];
    group.push(record);
    grouped.set(record.vehicleId, group);
  }
  const totals = { distanceKm: 0, quantity: 0 };
  for (const group of grouped.values()) {
    group.sort((a, b) => a.date.localeCompare(b.date) || a.odometerKm - b.odometerKm);
    let previous = group[0];
    let kwh = 0;
    for (const record of group.slice(1)) {
      kwh += record.kWh;
      const distance = record.odometerKm - previous.odometerKm;
      if (distance > 0 && kwh > 0) {
        totals.distanceKm += distance;
        totals.quantity += kwh;
      }
      previous = record;
      kwh = 0;
    }
  }
  return totals;
}

function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + Math.round(value * 100), 0);
}

function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function deriveAnalytics(localData: LocalData, preferences: Preferences, now = new Date()): AnalyticsSummary {
  const currencyMismatch = localData.currency !== preferences.currency;
  const currencyAvailable = isCurrencyCode(localData.currency) && isCurrencyCode(preferences.currency) && !currencyMismatch;
  const currencyNotice = currencyAvailable
    ? null
    : currencyMismatch
      ? "Mixed currencies detected: the database currency differs from the selected currency. Amount totals are unavailable; record amounts were not converted."
      : "The database currency is unavailable or invalid. Set one valid database currency to calculate amount totals.";

  const reportingEntries = [
    ...localData.fillUps.map((record) => ({ date: record.date, amount: record.totalAmount, category: "Fuel", vehicleId: record.vehicleId })),
    ...localData.chargingSessions.map((record) => ({ date: record.date, amount: record.totalAmount, category: "Charging", vehicleId: record.vehicleId })),
    ...localData.expenses.map((record) => ({ date: record.date, amount: record.amount, category: record.category, vehicleId: record.vehicleId })),
  ];
  const amountEntries = [
    ...reportingEntries,
    ...localData.maintenanceRecords.map((record) => ({ date: record.date, amount: record.cost, category: "Maintenance", vehicleId: record.vehicleId })),
  ];
  const totalCost = currencyAvailable ? sumCents([
    ...localData.fillUps.map((record) => record.totalAmount),
    ...localData.chargingSessions.map((record) => record.totalAmount),
    ...localData.expenses.map((record) => record.amount),
  ]) / 100 : null;
  const monthGroups = new Map<string, number[]>();
  for (const entry of reportingEntries) {
    const month = monthOf(entry.date);
    const values = monthGroups.get(month) ?? [];
    values.push(entry.amount);
    monthGroups.set(month, values);
  }
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (!monthGroups.has(currentMonth)) monthGroups.set(currentMonth, []);
  const monthlyTrend = [...monthGroups].sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amounts]) => ({ month, total: currencyAvailable ? sumCents(amounts) / 100 : null }));
  const currentMonthCost = monthlyTrend.find((item) => item.month === currentMonth)?.total ?? (currencyAvailable ? 0 : null);

  const categoryGroups = new Map<string, number[]>();
  for (const entry of reportingEntries) {
    const amounts = categoryGroups.get(entry.category) ?? [];
    amounts.push(entry.amount);
    categoryGroups.set(entry.category, amounts);
  }
  const categorySpend = [...categoryGroups].sort(([a], [b]) => a.localeCompare(b))
    .map(([category, amounts]) => ({ category, total: currencyAvailable ? sumCents(amounts) / 100 : null }));

  const fuel = fuelIntervals(localData.fillUps);
  const charging = chargingIntervals(localData.chargingSessions);
  const vehicleDistance = (vehicle: LocalData["vehicles"][number]): number | null => {
    if (vehicle.powertrain === "plug-in-hybrid") return null;
    return vehicle.powertrain === "electric"
      ? chargingIntervals(localData.chargingSessions, vehicle.id).distanceKm
      : fuelIntervals(localData.fillUps, vehicle.id).distanceKm;
  };
  const distanceKm = localData.vehicles.some((vehicle) => vehicle.powertrain === "plug-in-hybrid")
    ? null
    : localData.vehicles.reduce((sum, vehicle) => sum + (vehicleDistance(vehicle) ?? 0), 0);
  const fuelEfficiencyL100Km = fuel.distanceKm > 0 && fuel.quantity > 0 ? fuel.quantity / fuel.distanceKm * 100 : null;
  const energyEfficiencyKwhPer100Km = charging.distanceKm > 0 && charging.quantity > 0 ? charging.quantity / charging.distanceKm * 100 : null;
  const costPerKm = currencyAvailable && reportingEntries.length > 0 && distanceKm !== null && distanceKm > 0 && totalCost !== null ? totalCost / distanceKm : null;
  const tcoEntries = amountEntries.filter((entry) => localData.vehicles.find((vehicle) => vehicle.id === entry.vehicleId)?.tcoEnabled);
  const tcoVehicles = localData.vehicles.filter((vehicle) => vehicle.tcoEnabled);
  const tcoDistance = tcoVehicles.some((vehicle) => vehicle.powertrain === "plug-in-hybrid")
    ? null
    : tcoVehicles.reduce((sum, vehicle) => sum + (vehicleDistance(vehicle) ?? 0), 0);
  const tcoEstimate = currencyAvailable && tcoEntries.length > 0 && tcoDistance !== null && tcoDistance > 0
    ? sumCents(tcoEntries.map((entry) => entry.amount)) / 100 / tcoDistance
    : null;

  const vehicleComparison = localData.vehicles.map((vehicle) => {
    const vehicleFuel = fuelIntervals(localData.fillUps, vehicle.id);
    const vehicleCharging = chargingIntervals(localData.chargingSessions, vehicle.id);
    const distance = vehicleDistance(vehicle);
    const vehicleEntries = reportingEntries.filter((entry) => entry.vehicleId === vehicle.id);
    const vehicleCost = sumCents(vehicleEntries.map((entry) => entry.amount)) / 100;
    return {
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      distanceKm: distance,
      totalCost: currencyAvailable ? vehicleCost : null,
      fuelEfficiencyL100Km: vehicleFuel.distanceKm > 0 && vehicleFuel.quantity > 0 ? vehicleFuel.quantity / vehicleFuel.distanceKm * 100 : null,
      energyEfficiencyKwhPer100Km: vehicleCharging.distanceKm > 0 && vehicleCharging.quantity > 0 ? vehicleCharging.quantity / vehicleCharging.distanceKm * 100 : null,
      costPerKm: currencyAvailable && vehicleEntries.length > 0 && distance !== null && distance > 0 ? vehicleCost / distance : null,
      tcoEnabled: vehicle.tcoEnabled,
    };
  });

  return {
    totalCost,
    currentMonthCost,
    monthlyTrend,
    categorySpend,
    vehicleComparison,
    distanceKm,
    fuelEfficiencyL100Km,
    energyEfficiencyKwhPer100Km,
    costPerKm,
    tcoEstimate,
    currencyNotice,
  };
}
