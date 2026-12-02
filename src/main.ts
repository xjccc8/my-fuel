/// <reference types="vite/client" />

import "./styles.css";
import { parseBackup, serializeBackup, type LocalData } from "./backup";
import { chargingSessionsFromCsv, chargingSessionsToCsv, completedFuelIntervals, createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle, currentOdometerKm, expensesFromCsv, expensesToCsv, fillUpsFromCsv, fillUpsToCsv, isOilType, lifetimeMetrics, maintenanceRecordsFromCsv, maintenanceRecordsToCsv, maintenanceStatus, oilTypeLabels, powertrainLabels, syncVehicleOdometers, type ChargingSession, type Expense, type FillUp, type FuelEconomyInterval, type MaintenanceRecord, type Powertrain, type Vehicle, vehiclesFromCsv, vehiclesToCsv, type VehicleInput } from "./core";
import { convertDistance, convertEfficiency, convertEnergyEfficiency, convertVolume, deriveAnalytics } from "./analytics";
import { mergeImportedData, previewJsonBackup } from "./portability";
import { loadPreferences, resetPreferences, savePreferences, validatePreferences, type Preferences } from "./preferences";
import { loadDatabaseSnapshot, saveDatabase } from "./storage";
import { registerPwa, type PwaController, type PwaStatus } from "./registerPwa";

type Tab = "overview" | "fuel" | "garage" | "insights" | "settings";
type PrimaryTab = Exclude<Tab, "settings">;
type RouteTarget = Tab | "costs";
const primaryTabs: PrimaryTab[] = ["overview", "fuel", "garage", "insights"];
let activeTab: Tab = "overview";
let insightsView: "summary" | "costs" = "summary";
let fuelView: "fill-ups" | "charging" = "fill-ups";
let selectedVehicleId: string | null = null;
let fillUps: FillUp[] = [];
let expenses: Expense[] = [];
let chargingSessions: ChargingSession[] = [];
let maintenanceRecords: MaintenanceRecord[] = [];
let vehicles: Vehicle[] = [];
let preferences: Preferences = loadPreferences();
let databaseCurrency = preferences.currency;
let databaseRevision = 0;
let pwaStatus: PwaStatus = { online: true, update: "checking" };
let pwaController: PwaController | null = null;
let applicationReady = false;
const filters = {
  fillUpsVehicle: "",
  fillUpsMonth: "",
  chargingVehicle: "",
  chargingMonth: "",
  expensesVehicle: "",
  expensesMonth: "",
  expensesCategory: "",
  maintenanceVehicle: "",
  maintenanceMonth: "",
  maintenanceCategory: "",
};

async function commitData(data: Omit<LocalData, "currency"> & { currency?: string }): Promise<void> {
  const canonicalData: LocalData = { ...data, currency: data.currency ?? databaseCurrency };
  databaseRevision = await saveDatabase(canonicalData, databaseRevision);
  databaseCurrency = canonicalData.currency;
  vehicles = data.vehicles;
  if (!vehicles.some((vehicle) => vehicle.id === selectedVehicleId)) {
    selectedVehicleId = vehicles[0]?.id ?? null;
  }
  fillUps = data.fillUps;
  expenses = data.expenses;
  chargingSessions = data.chargingSessions;
  maintenanceRecords = data.maintenanceRecords;
  if (preferences.currency !== databaseCurrency) {
    preferences = { ...preferences, currency: databaseCurrency };
    try { savePreferences(preferences); } catch { /* The canonical database currency remains authoritative. */ }
  }
}

function currentLocalData(): LocalData {
  return { vehicles, fillUps, expenses, chargingSessions, maintenanceRecords, currency: databaseCurrency };
}

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Application root is missing.");
const app = root;

async function initialize(): Promise<void> {
  const appearancePreference = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: light)") : null;
  appearancePreference?.addEventListener("change", () => {
    if (preferences.theme === "system") applyTheme();
  });
  app.innerHTML = `<main class="shell"><section class="content"><div class="empty"><h2>Loading your local data</h2></div></section></main>`;
  try {
    const loadedDatabase = await loadDatabaseSnapshot(preferences.currency);
    const storedData = loadedDatabase.data;
    databaseRevision = loadedDatabase.revision;
    databaseCurrency = storedData.currency;
    if (preferences.currency !== databaseCurrency) preferences = { ...preferences, currency: databaseCurrency };
    const nextFillUps = storedData.fillUps;
    const nextExpenses = storedData.expenses;
    const nextChargingSessions = storedData.chargingSessions;
    const nextMaintenanceRecords = storedData.maintenanceRecords;
    const storedVehicles = storedData.vehicles;
    const nextVehicles = syncVehicleOdometers(storedVehicles, nextFillUps, nextChargingSessions);
    if (nextVehicles.some((vehicle, index) => vehicle.currentOdometerKm !== storedVehicles[index]?.currentOdometerKm)) {
      databaseRevision = await saveDatabase({ ...storedData, vehicles: nextVehicles }, databaseRevision);
    }
    vehicles = nextVehicles;
    selectedVehicleId = vehicles[0]?.id ?? null;
    fillUps = nextFillUps;
    expenses = nextExpenses;
    chargingSessions = nextChargingSessions;
    maintenanceRecords = nextMaintenanceRecords;
    if (import.meta.env.PROD) {
      pwaController = registerPwa((status) => {
        pwaStatus = status;
        if (applicationReady) render();
      });
    } else {
      pwaStatus = { online: true, update: "unavailable" };
    }
    applicationReady = true;
    render();
  } catch (error) {
    app.innerHTML = `<main class="shell"><section class="content"><div class="empty"><h2>Unable to load your local data</h2><p>${escapeHtml(error instanceof Error ? error.message : "The saved database could not be opened.")}</p></div></section></main>`;
  }
}

function download(filename: string, content: string, type: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function render(): void {
  applyTheme();
  const activeDestination = activeTab === "settings" ? "" : activeTab;
  app.innerHTML = `
    <main class="app-shell">
      <nav class="primary-nav" aria-label="Primary navigation">
        <div class="nav-wordmark">MY FUEL</div>
        ${primaryTabs.map((tab) => `<button class="nav-destination ${tab === activeDestination ? "active" : ""}" data-tab="${tab}" ${tab === activeDestination ? 'aria-current="page"' : ""}><span class="nav-icon">${tabIcon(tab)}</span><span>${tabLabel(tab)}</span></button>`).join("")}
      </nav>
      <div class="app-frame">
        <header class="topbar">
          <div class="topbar-heading"><p class="eyebrow">DRIVING COMPANION</p><h1 tabindex="-1">${tabLabel(activeTab)}</h1></div>
          <div class="topbar-controls">
            ${renderVehicleSwitcher()}
            <button class="profile-button" aria-label="Open profile and settings" data-action="open-settings"><span class="profile-icon">${profileIcon()}</span><span>Settings</span></button>
          </div>
          <p class="pwa-status" role="status" aria-live="polite"><span>${pwaStatus.online ? "Online" : "Offline"}</span><span class="pwa-update"> · ${pwaStatus.update === "available" ? "App update ready" : pwaStatus.update === "ready" ? "App shell ready" : pwaStatus.update === "checking" ? "Checking for updates" : "Updates unavailable"}</span>${pwaStatus.update === "available" ? '<button class="pwa-update-button" data-action="apply-update">Reload to update</button>' : ""}</p>
        </header>
        <section class="content">${renderTab()}</section>
      </div>
    </main>`;
  app.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) => button.addEventListener("click", () => {
    const target = button.dataset.tab as RouteTarget;
    if (target === "costs") {
      activeTab = "insights";
      insightsView = "costs";
    } else {
      activeTab = target;
      if (target === "insights") insightsView = "summary";
    }
    render();
    if (target === "costs") app.querySelector<HTMLHeadingElement>("h1")?.focus();
    else app.querySelector<HTMLButtonElement>(`[data-tab="${target}"]`)?.focus();
  }));
  app.querySelectorAll<HTMLButtonElement>("[data-fuel-view]").forEach((button) => button.addEventListener("click", () => {
    const target = button.dataset.fuelView;
    if (target !== "fill-ups" && target !== "charging") return;
    fuelView = target;
    render();
    app.querySelector<HTMLButtonElement>(`[data-fuel-view="${target}"]`)?.focus();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="view-vehicle-overview"]').forEach((button) => button.addEventListener("click", () => {
    const vehicle = vehicles.find((item) => item.id === button.dataset.vehicleId);
    if (!vehicle) return;
    selectedVehicleId = vehicle.id;
    activeTab = "overview";
    render();
    app.querySelector<HTMLHeadingElement>("h1")?.focus();
  }));
  const vehicleSwitcher = app.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]');
  vehicleSwitcher?.addEventListener("change", () => {
    selectedVehicleId = vehicleSwitcher.value || null;
    render();
    app.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.focus();
  });
  app.querySelector<HTMLButtonElement>("[data-action=open-settings]")?.addEventListener("click", () => {
    activeTab = "settings";
    render();
    app.querySelector<HTMLHeadingElement>("h1")?.focus();
  });
  app.querySelector<HTMLButtonElement>("[data-action=apply-update]")?.addEventListener("click", () => pwaController?.activateUpdate());
  app.querySelectorAll<HTMLButtonElement>("[data-action=add-car]").forEach((button) => button.addEventListener("click", () => showVehicleForm()));
  app.querySelectorAll<HTMLButtonElement>("[data-action=add-fill-up]").forEach((button) => button.addEventListener("click", () => showFillUpForm(undefined, button.dataset.vehicleId)));
  app.querySelectorAll<HTMLButtonElement>("[data-action=add-expense]").forEach((button) => button.addEventListener("click", () => showExpenseForm(undefined, button.dataset.vehicleId)));
  app.querySelectorAll<HTMLButtonElement>("[data-action=add-charging]").forEach((button) => button.addEventListener("click", () => showChargingForm(undefined, button.dataset.vehicleId)));
  app.querySelectorAll<HTMLButtonElement>("[data-action=add-maintenance]").forEach((button) => button.addEventListener("click", () => showMaintenanceForm(undefined, button.dataset.vehicleId)));
  app.querySelectorAll<HTMLButtonElement>("[data-delete-id]").forEach((button) => button.addEventListener("click", () => deleteVehicle(button.dataset.deleteId ?? "")));
  app.querySelectorAll<HTMLButtonElement>("[data-edit-vehicle]").forEach((button) => button.addEventListener("click", () => showVehicleForm(button.dataset.editVehicle)));
  app.querySelectorAll<HTMLButtonElement>("[data-delete-fill-up]").forEach((button) => button.addEventListener("click", () => deleteRecord("fill-ups", button.dataset.deleteFillUp ?? "")));
  app.querySelectorAll<HTMLButtonElement>("[data-delete-expense]").forEach((button) => button.addEventListener("click", () => deleteRecord("expenses", button.dataset.deleteExpense ?? "")));
  app.querySelectorAll<HTMLButtonElement>("[data-edit-fill-up]").forEach((button) => button.addEventListener("click", () => showFillUpForm(button.dataset.editFillUp)));
  app.querySelectorAll<HTMLButtonElement>("[data-edit-expense]").forEach((button) => button.addEventListener("click", () => showExpenseForm(button.dataset.editExpense)));
  app.querySelectorAll<HTMLButtonElement>("[data-delete-charging]").forEach((button) => button.addEventListener("click", () => deleteRecord("charging", button.dataset.deleteCharging ?? "")));
  app.querySelectorAll<HTMLButtonElement>("[data-edit-charging]").forEach((button) => button.addEventListener("click", () => showChargingForm(button.dataset.editCharging)));
  app.querySelectorAll<HTMLButtonElement>("[data-delete-maintenance]").forEach((button) => button.addEventListener("click", () => deleteRecord("maintenance", button.dataset.deleteMaintenance ?? "")));
  app.querySelectorAll<HTMLButtonElement>("[data-edit-maintenance]").forEach((button) => button.addEventListener("click", () => showMaintenanceForm(button.dataset.editMaintenance)));
  app.querySelectorAll<HTMLSelectElement>("[data-filter]").forEach((select) => select.addEventListener("change", () => renderFilteredRecords(select.dataset.filter as keyof typeof filters, select.value)));
  app.querySelectorAll<HTMLSelectElement | HTMLInputElement>("[data-preference]").forEach((input) => input.addEventListener("change", () => updatePreference(input.dataset.preference as keyof Preferences, input.value)));
  app.querySelector<HTMLButtonElement>("[data-action=reset-preferences]")?.addEventListener("click", async () => {
    try {
      preferences = { ...resetPreferences(), currency: databaseCurrency };
      render();
    } catch {
      const error = app.querySelector<HTMLElement>("[data-preference-error]");
      if (error) error.textContent = "Unable to reset preferences on this device.";
    }
  });
  app.querySelector<HTMLButtonElement>("[data-action=clear-data]")?.addEventListener("click", () => clearLocalData());
  app.querySelector<HTMLButtonElement>("[data-action=export]")?.addEventListener("click", () => download("my-fuel-vehicles.csv", vehiclesToCsv(vehicles), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-fill-ups]")?.addEventListener("click", () => download("my-fuel-fill-ups.csv", fillUpsToCsv(fillUps), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-expenses]")?.addEventListener("click", () => download("my-fuel-expenses.csv", expensesToCsv(expenses), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-charging]")?.addEventListener("click", () => download("my-fuel-charging.csv", chargingSessionsToCsv(chargingSessions), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-maintenance]")?.addEventListener("click", () => download("my-fuel-maintenance.csv", maintenanceRecordsToCsv(maintenanceRecords), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=backup]")?.addEventListener("click", () => download("my-fuel-backup.json", serializeBackup(currentLocalData()), "application/json"));
  app.querySelectorAll<HTMLButtonElement>("[data-action=import]").forEach((button) => button.addEventListener("click", () => chooseImport(button.dataset.format as "json" | "csv")));
  app.querySelectorAll<HTMLButtonElement>("[data-action=import-records]").forEach((button) => button.addEventListener("click", () => chooseRecordImport(button.dataset.recordType as "fill-ups" | "expenses" | "charging" | "maintenance")));
}

function renderTab(): string {
  if (activeTab === "overview") return renderOverview();
  if (activeTab === "fuel") return renderFuelTab();
  if (activeTab === "insights") return insightsView === "costs" ? renderExpenses() : renderInsights();
  if (activeTab === "garage") return renderGarage();
  if (activeTab === "settings") return renderSettings();
  return "";
}

function renderVehicleSwitcher(): string {
  const options = vehicles.map((vehicle) =>
    `<option value="${escapeHtml(vehicle.id)}" ${selectedVehicleId === vehicle.id ? "selected" : ""}>${escapeHtml(vehicle.name)}</option>`,
  ).join("");
  return `<label class="vehicle-switcher"><span class="sr-only">Active car</span><select data-control="vehicle-switcher" aria-label="Active car" ${vehicles.length ? "" : "disabled"}>${vehicles.length ? options : '<option value="">No cars added</option>'}</select></label>`;
}

function renderSettings(): string {
  const option = (value: string, label: string, current: string) => `<option value="${value}" ${current === value ? "selected" : ""}>${label}</option>`;
  return `<section class="panel settings-panel"><p class="eyebrow">PERSONALIZE</p><h2>Appearance & units</h2><p class="muted">Records remain stored in canonical kilometres, litres, kWh, and the database currency. These preferences only control display.</p><label>Theme<select data-preference="theme">${option("system", "Use device setting", preferences.theme)}${option("light", "Light", preferences.theme)}${option("dark", "Dark", preferences.theme)}</select></label><div class="settings-grid"><label>Distance<select data-preference="distanceUnit">${option("km", "Kilometres (km)", preferences.distanceUnit)}${option("mi", "Miles (mi)", preferences.distanceUnit)}</select></label><label>Volume<select data-preference="volumeUnit">${option("l", "Litres (L)", preferences.volumeUnit)}${option("gal", "US gallons (gal)", preferences.volumeUnit)}</select></label><label>Fuel efficiency<select data-preference="efficiencyUnit">${option("l100km", "L/100 km", preferences.efficiencyUnit)}${option("kmL", "km/L", preferences.efficiencyUnit)}${option("mpg", "US mpg", preferences.efficiencyUnit)}</select></label><label>Energy efficiency<select data-preference="energyUnit">${option("kwh100km", "kWh/100 km", preferences.energyUnit)}${option("miKwh", "mi/kWh", preferences.energyUnit)}</select></label><label>Database currency code<input data-preference="currency" value="${escapeHtml(preferences.currency)}" minlength="3" maxlength="3" pattern="[A-Za-z]{3}" autocomplete="off" aria-describedby="currency-help"></label></div><p id="currency-help" class="muted">One currency applies to every amount. Changing this code does not convert existing records.</p><p class="error" data-preference-error aria-live="polite"></p><button class="secondary" data-action="reset-preferences">Reset preferences</button></section><section class="panel settings-panel"><h2>Privacy & local data</h2><p class="muted">Your records and analytics stay on this device. No account, telemetry, or server-side records are used. Export a backup before clearing local data.</p><button class="secondary" data-action="backup">Create JSON backup</button><button class="secondary" data-action="import" data-format="json">Restore JSON backup</button><button class="secondary" data-action="export">Export vehicles as CSV</button><button class="secondary" data-action="import" data-format="csv">Import vehicles from CSV</button><button class="secondary" data-action="export-fill-ups">Export fill-ups as CSV</button><button class="secondary" data-action="import-records" data-record-type="fill-ups">Import fill-ups from CSV</button><button class="secondary" data-action="export-expenses">Export expenses as CSV</button><button class="secondary" data-action="import-records" data-record-type="expenses">Import expenses from CSV</button><button class="secondary" data-action="export-charging">Export charging as CSV</button><button class="secondary" data-action="import-records" data-record-type="charging">Import charging from CSV</button><button class="secondary" data-action="export-maintenance">Export maintenance as CSV</button><button class="secondary" data-action="import-records" data-record-type="maintenance">Import maintenance from CSV</button><button class="danger-button" data-action="clear-data">Delete all local data</button></section>`;
}

async function updatePreference(key: keyof Preferences, value: string): Promise<void> {
  const candidate = { ...preferences, [key]: key === "currency" ? value.toUpperCase() : value } as Preferences;
  const errors = validatePreferences(candidate);
  const error = app.querySelector<HTMLElement>("[data-preference-error]");
  if (errors.length) {
    if (error) error.textContent = errors.join(" ");
    return;
  }
  try {
    if (key === "currency" && candidate.currency !== databaseCurrency) {
      if (!window.confirm(`Change database currency to ${candidate.currency}? Historical amounts will not be converted and will be displayed using this currency code.`)) {
        render();
        return;
      }
      await commitData({ ...currentLocalData(), currency: candidate.currency });
    }
    preferences = savePreferences(candidate);
    render();
  } catch {
    if (error) error.textContent = "Unable to save preferences on this device.";
  }
}

function applyTheme(): void {
  const rootElement = document.documentElement;
  if (!rootElement) return;
  const theme = preferences.theme === "system"
    ? typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"
    : preferences.theme;
  rootElement.dataset.theme = theme;
  rootElement.style.colorScheme = theme;
}

async function clearLocalData(): Promise<void> {
  if (!window.confirm("Delete every vehicle and record stored on this device? This cannot be undone. Export a backup first if you may need it.")) return;
  try {
    await commitData({ vehicles: [], fillUps: [], expenses: [], chargingSessions: [], maintenanceRecords: [] });
    Object.keys(filters).forEach((key) => { filters[key as keyof typeof filters] = ""; });
    activeTab = "garage";
    render();
  } catch (error) {
    window.alert(error instanceof Error ? error.message : "Local data could not be deleted.");
  }
}

function renderGarage(): string {
  const vehiclesMarkup = vehicles.length ? `<div class="cards">${vehicles.map((v) => {
    const maintenance = vehicleMaintenanceStatus(v);
    const metrics = lifetimeMetrics(fillUps, v.id);
    const carFillUps = fillUps.filter((item) => item.vehicleId === v.id).length;
    const carExpenses = expenses.filter((item) => item.vehicleId === v.id).length;
    const dueLabel = maintenance.remainingKm !== null && maintenance.remainingKm <= 0 ? "Due" : maintenance.nextDueKm ? formatDistance(maintenance.nextDueKm) : "—";
    const serviceLabel = maintenance.remainingKm === null ? maintenance.label : maintenance.remainingKm <= 0 ? maintenance.label : `${formatDistance(maintenance.remainingKm)} remaining`;
    return `<article class="card vehicle-card"><div class="vehicle-main"><div class="vehicle-title"><span class="vehicle-mark">🚙</span><div><h2>${escapeHtml(v.name)}</h2><p>${escapeHtml(v.type)} · ${v.year}</p></div></div><div class="vehicle-metrics"><span><strong>${formatDistance(currentOdometerKm(v, fillUps, chargingSessions))}</strong> odometer</span><span><strong>${metrics.kmPerLiter ? formatFuelEfficiency(100 / metrics.kmPerLiter) : "—"}</strong> economy</span><span><strong>${dueLabel}</strong> service due</span></div><p class="maintenance">${v.oilType ? `${oilTypeLabels[v.oilType] ?? escapeHtml(v.oilType)} oil · ${serviceLabel}` : serviceLabel}</p></div><div class="vehicle-footer"><span class="badge">${powertrainLabels[v.powertrain]}</span><span class="record-count">${carFillUps} fill-ups · ${carExpenses} expenses</span><div class="card-actions"><button class="edit" data-action="view-vehicle-overview" data-vehicle-id="${escapeHtml(v.id)}" aria-label="Open ${escapeHtml(v.name)} overview">Overview</button><button class="edit" data-action="add-fill-up" data-vehicle-id="${escapeHtml(v.id)}">＋ Fuel</button><button class="edit" data-action="add-expense" data-vehicle-id="${escapeHtml(v.id)}">＋ Cost</button><button class="edit" data-action="add-maintenance" data-vehicle-id="${escapeHtml(v.id)}">＋ Service</button><button class="edit" data-edit-vehicle="${escapeHtml(v.id)}" aria-label="Edit ${escapeHtml(v.name)}">Edit</button><button class="delete" data-delete-id="${escapeHtml(v.id)}" aria-label="Delete ${escapeHtml(v.name)}">×</button></div></div></article>`;
  }).join("")}</div>` : `<div class="empty"><div class="empty-icon">🚙</div><h2>Start with your first car</h2><p>Add a car to connect fuel records, expenses, maintenance reminders, and lifetime statistics.</p><button class="primary" data-action="add-car">Add car</button></div>`;
  if (!vehicles.length) return vehiclesMarkup;
  const records = maintenanceRecords
    .filter((record) => !filters.maintenanceVehicle || record.vehicleId === filters.maintenanceVehicle)
    .filter((record) => !filters.maintenanceMonth || record.date.slice(0, 7) === filters.maintenanceMonth)
    .filter((record) => !filters.maintenanceCategory || record.category === filters.maintenanceCategory)
    .sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="hero"><div><p class="eyebrow">YOUR GARAGE</p><h2>Everything in one place</h2><p class="muted">Track each car, then jump straight into fuel, costs, or insights.</p></div><button class="primary" data-action="add-car">＋ Add car</button></div>${vehiclesMarkup}<section class="panel maintenance-log" aria-labelledby="maintenance-heading"><div class="section-heading"><div><p class="eyebrow">SERVICE HISTORY</p><h2 id="maintenance-heading">Maintenance log</h2><p class="muted">${maintenanceRecords.length} maintenance records saved locally.</p></div><button class="primary" data-action="add-maintenance">＋ Add maintenance</button></div><div class="filters">${filterSelect("maintenanceVehicle", "Filter by car", `<option value="">All cars</option>${vehicleOptions(filters.maintenanceVehicle)}`, filters.maintenanceVehicle)}${filterSelect("maintenanceMonth", "Filter by period", monthOptions(maintenanceRecords, filters.maintenanceMonth), filters.maintenanceMonth)}${filterSelect("maintenanceCategory", "Filter by category", categoryOptions(maintenanceRecords, filters.maintenanceCategory), filters.maintenanceCategory)}</div>${records.length ? `<div class="cards">${records.map((record) => renderMaintenanceRecord(record)).join("")}</div>` : `<p class="muted">No maintenance records match these filters.</p>`}</section>`;
}

function renderFuelTab(): string {
  if (!vehicles.length) return `<div class="empty"><div class="empty-icon">⛽</div><h2>Connect a car first</h2><p>Add your vehicle once, then every fuel entry and charging session stays linked to it.</p><button class="primary" data-action="add-car">Add car</button><button class="secondary" data-tab="garage">View cars</button></div>`;
  const compatibleVehicles = vehicles.filter((vehicle) => vehicle.powertrain === "plug-in-hybrid" || vehicle.powertrain === "electric");
  const intervals = completedFuelIntervals(fillUps);
  const intervalByFillUpId = new Map<string, FuelEconomyInterval>();
  for (const interval of intervals) {
    for (const fillUpId of interval.fillUpIds) {
      if (fillUpId !== interval.startFillUpId) intervalByFillUpId.set(fillUpId, interval);
    }
  }
  const fullTanksByVehicle = new Map<string, FillUp[]>();
  for (const item of fillUps.filter((fillUp) => fillUp.fullTank)) {
    const entries = fullTanksByVehicle.get(item.vehicleId) ?? [];
    entries.push(item);
    fullTanksByVehicle.set(item.vehicleId, entries);
  }
  const compareFillUps = (a: FillUp, b: FillUp) => a.date.localeCompare(b.date) || a.odometerKm - b.odometerKm;
  const baselineFillUpIds = new Set<string>();
  const latestFullTankByVehicle = new Map<string, FillUp>();
  for (const [vehicleId, fullTanks] of fullTanksByVehicle) {
    fullTanks.sort(compareFillUps);
    if (fullTanks[0]) baselineFillUpIds.add(fullTanks[0].id);
    if (fullTanks.at(-1)) latestFullTankByVehicle.set(vehicleId, fullTanks.at(-1)!);
  }
  const intervalStatus = (item: FillUp): string => {
    const interval = intervalByFillUpId.get(item.id);
    if (interval && item.id !== interval.endFillUpId) {
      const endingFillUp = fillUps.find((fillUp) => fillUp.id === interval.endFillUpId);
      return `Included in interval ending ${endingFillUp ? formatDate(endingFillUp.date) : "at the next full-tank fill-up"}.`;
    }
    if (interval) return "Completed full-to-full interval.";
    if (item.fullTank) {
      return baselineFillUpIds.has(item.id)
        ? "Baseline full-tank reading; no economy yet."
        : "No valid interval: check that fill-ups are ordered and the odometer increases between full-tank readings.";
    }
    const baseline = fullTanksByVehicle.get(item.vehicleId)?.[0];
    if (!baseline) return "Not included: log a full-tank reading to establish a baseline.";
    const latestFullTank = latestFullTankByVehicle.get(item.vehicleId);
    if (latestFullTank && compareFillUps(item, latestFullTank) > 0) {
      return "Still accumulating toward the next full-tank interval.";
    }
    return "Not included in a valid full-to-full interval.";
  };
  const records = fillUps
    .filter((item) => !filters.fillUpsVehicle || item.vehicleId === filters.fillUpsVehicle)
    .filter((item) => !filters.fillUpsMonth || item.date.slice(0, 7) === filters.fillUpsMonth)
    .sort((a, b) => b.date.localeCompare(a.date) || b.odometerKm - a.odometerKm);
  const sessions = chargingSessions
    .filter((item) => !filters.chargingVehicle || item.vehicleId === filters.chargingVehicle)
    .filter((item) => !filters.chargingMonth || item.date.slice(0, 7) === filters.chargingMonth)
    .sort((a, b) => b.date.localeCompare(a.date));
  const navigation = `<div class="fuel-subnav" role="group" aria-label="Fuel record type"><button class="fuel-subnav-button" data-fuel-view="fill-ups" aria-pressed="${fuelView === "fill-ups"}">Fill-ups</button>${compatibleVehicles.length ? `<button class="fuel-subnav-button" data-fuel-view="charging" aria-pressed="${fuelView === "charging"}">Charging</button>` : ""}</div>`;
  const fillUpPanel = `<section aria-labelledby="fuel-heading"><div class="section-heading"><div><p class="eyebrow">FUEL LOG</p><h2 id="fuel-heading">Fill-ups</h2><p class="muted">${records.length} fill-ups saved locally.</p></div><button class="primary" data-action="add-fill-up">＋ Add fill-up</button></div><div class="filters">${filterSelect("fillUpsVehicle", "Filter by car", `<option value="">All cars</option>${vehicleOptions(filters.fillUpsVehicle)}`, filters.fillUpsVehicle)}${filterSelect("fillUpsMonth", "Filter by period", monthOptions(fillUps, filters.fillUpsMonth), filters.fillUpsMonth)}</div>${records.length ? `<div class="cards">${records.map((record) => renderFillUpRecord(record, intervalByFillUpId.get(record.id), intervalStatus(record))).join("")}</div>` : `<div class="empty compact"><h2>No fill-ups match these filters</h2><p>Add a fill-up to track your fuel history.</p></div>`}</section>${compatibleVehicles.length ? "" : `<p class="muted charging-availability">Charging is available for plug-in hybrid and electric vehicles. Add one to record charging sessions.</p>`}`;
  const chargingPanel = compatibleVehicles.length ? `<section aria-labelledby="charging-heading"><div class="section-heading"><div><p class="eyebrow">CHARGING LOG</p><h2 id="charging-heading">Charging sessions</h2><p class="muted">${sessions.length} charging sessions shown.</p></div><button class="primary" data-action="add-charging">＋ Add charging</button></div><div class="filters">${filterSelect("chargingVehicle", "Filter by car", `<option value="">All compatible cars</option>${vehicleOptions(filters.chargingVehicle)}`, filters.chargingVehicle, compatibleVehicles)}${filterSelect("chargingMonth", "Filter by period", monthOptions(chargingSessions, filters.chargingMonth), filters.chargingMonth)}</div>${sessions.length ? `<div class="cards">${sessions.map((session) => renderChargingRecord(session)).join("")}</div>` : `<p class="muted">No charging sessions match these filters.</p>`}</section>` : "";
  return `${navigation}${fuelView === "charging" && compatibleVehicles.length ? chargingPanel : fillUpPanel}`;
}

function renderExpenses(): string {
  if (!vehicles.length) return `<div class="empty"><div class="empty-icon">⚠</div><h2>Connect a car first</h2><p>Add your vehicle once, then every cost stays linked to it.</p><button class="primary" data-action="add-car">Add car</button><button class="secondary" data-tab="garage">View cars</button></div>`;
  const records = expenses
    .filter((item) => !filters.expensesVehicle || item.vehicleId === filters.expensesVehicle)
    .filter((item) => !filters.expensesMonth || item.date.slice(0, 7) === filters.expensesMonth)
    .filter((item) => !filters.expensesCategory || item.category === filters.expensesCategory)
    .sort((a, b) => b.date.localeCompare(a.date));
  const categoryTotals = new Map<string, number>();
  for (const expense of records) categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? 0) + expense.amount);
  const categorySummary = categoryTotals.size ? `<div class="category-grid">${[...categoryTotals].sort(([a], [b]) => a.localeCompare(b)).map(([category, amount]) => `<article class="stat-card"><strong>${formatMoney(amount)}</strong><span>${escapeHtml(category)}</span></article>`).join("")}</div>` : `<p class="muted">Categories appear here when you add expenses.</p>`;
  return `<section aria-labelledby="expenses-heading"><div class="section-heading"><div><p class="eyebrow">COST LOG</p><h2 id="expenses-heading">Expenses</h2><p class="muted">${records.length} expenses saved locally.</p></div><button class="primary" data-action="add-expense">＋ Add expense</button></div><section class="panel category-summary"><h2>Expense categories</h2>${categorySummary}</section><p class="muted maintenance-link">Maintenance is tracked separately in the service log; those records are not included in expense totals. <button class="edit" data-tab="garage">View maintenance log</button></p><div class="filters">${filterSelect("expensesVehicle", "Filter by car", `<option value="">All cars</option>${vehicleOptions(filters.expensesVehicle)}`, filters.expensesVehicle)}${filterSelect("expensesMonth", "Filter by period", monthOptions(expenses, filters.expensesMonth), filters.expensesMonth)}${filterSelect("expensesCategory", "Filter by category", categoryOptions(expenses, filters.expensesCategory), filters.expensesCategory)}</div>${records.length ? `<div class="cards">${records.map((record) => renderExpenseRecord(record)).join("")}</div>` : `<div class="empty compact"><h2>No expenses match these filters</h2><p>Add an expense or adjust the selected filters.</p></div>`}</section>`;
}

function renderFillUpRecord(item: FillUp, interval: FuelEconomyInterval | undefined, status: string): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  const intervalResult = interval && item.id === interval.endFillUpId
    ? `<p class="interval-result">${formatFuelEfficiency(100 / interval.kmPerLiter)} · ${formatDistance(interval.distanceKm)} · ${formatVolume(interval.liters)}</p>`
    : "";
  return `<article class="card record fuel-record" data-fill-up-id="${escapeHtml(item.id)}"><div><h3>${formatVolume(item.liters)} · ${formatMoney(item.totalAmount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${formatDistance(item.odometerKm)}</p>${intervalResult}<p class="interval-status">${escapeHtml(status)}</p></div><div class="card-actions"><button class="edit" data-edit-fill-up="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-fill-up="${escapeHtml(item.id)}" aria-label="Delete fill-up">×</button></div></article>`;
}

function renderExpenseRecord(item: Expense): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${escapeHtml(item.category)} · ${formatMoney(item.amount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)}</p></div><div class="card-actions"><button class="edit" data-edit-expense="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-expense="${escapeHtml(item.id)}" aria-label="Delete expense">×</button></div></article>`;
}

function renderChargingRecord(item: ChargingSession): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${item.kWh.toFixed(1)} kWh · ${formatMoney(item.totalAmount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${formatDistance(item.odometerKm)} · ${escapeHtml(item.chargerType)}${item.location ? ` · ${escapeHtml(item.location)}` : ""}</p></div><div class="card-actions"><button class="edit" data-edit-charging="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-charging="${escapeHtml(item.id)}" aria-label="Delete charging session">×</button></div></article>`;
}

function renderMaintenanceRecord(item: MaintenanceRecord): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${escapeHtml(item.category)} · ${formatMoney(item.cost)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${formatDistance(item.odometerKm)}${item.provider ? ` · ${escapeHtml(item.provider)}` : ""}</p></div><div class="card-actions"><button class="edit" data-edit-maintenance="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-maintenance="${escapeHtml(item.id)}" aria-label="Delete maintenance record">×</button></div></article>`;
}

function filterSelect(name: keyof typeof filters, label: string, options: string, selected: string, optionVehicles = vehicles): string {
  const scopedOptions = name === "chargingVehicle"
    ? `<option value="">All compatible cars</option>${optionVehicles.map((vehicle) => `<option value="${escapeHtml(vehicle.id)}" ${selected === vehicle.id ? "selected" : ""}>${escapeHtml(vehicle.name)}</option>`).join("")}`
    : options;
  return `<label class="filter-label">${label}<select aria-label="${label}" data-filter="${name}">${scopedOptions}</select></label>`;
}

function monthOptions(records: Array<{ date: string }>, selected: string): string {
  const months = [...new Set(records.map((record) => record.date.slice(0, 7)))].sort().reverse();
  return `<option value="">All periods</option>${months.map((month) => `<option value="${month}" ${selected === month ? "selected" : ""}>${month}</option>`).join("")}`;
}

function categoryOptions(records: Array<{ category: string }>, selected: string): string {
  const categories = [...new Set(records.map((record) => record.category))].sort((a, b) => a.localeCompare(b));
  return `<option value="">All categories</option>${categories.map((category) => `<option value="${escapeHtml(category)}" ${selected === category ? "selected" : ""}>${escapeHtml(category)}</option>`).join("")}`;
}

function renderOverview(): string {
  if (!vehicles.length) {
    return `<section class="overview-empty empty"><p class="eyebrow">YOUR OVERVIEW</p><h2>Start with your first car</h2><p>Add a vehicle to begin tracking fuel economy, costs, and service history.</p><button class="primary" data-action="add-car">Add your first car</button></section>`;
  }

  const vehicle = vehicles.find((item) => item.id === selectedVehicleId) ?? vehicles[0];
  const vehicleFillUps = fillUps
    .filter((item) => item.vehicleId === vehicle.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.odometerKm - a.odometerKm);
  const intervals = completedFuelIntervals(fillUps, vehicle.id);
  const lifetime = lifetimeMetrics(fillUps, vehicle.id);
  const latest = intervals[intervals.length - 1];
  const previous = intervals[intervals.length - 2];
  const latestFillUp = latest && vehicleFillUps.find((item) => item.id === latest.endFillUpId);
  const comparison = latest && previous
    ? overviewIntervalComparison(previous, latest)
    : "";
  const hasFullTankBaseline = vehicleFillUps.some((item) => item.fullTank);
  const newestFirst = vehicleFillUps;
  const lastFullTankIndex = newestFirst.findIndex((item) => item.fullTank);
  const hasPendingPartial = lastFullTankIndex > 0 && newestFirst.slice(0, lastFullTankIndex).some((item) => !item.fullTank);
  const economyGuidance = !hasFullTankBaseline
    ? "Log a full-tank fill-up to establish your baseline."
    : hasPendingPartial
      ? "Complete the current interval with a full-tank fill-up at a higher odometer reading."
      : "Log another full-tank fill-up at a higher odometer reading to complete an interval.";
  const economyValue = lifetime.kmPerLiter === null ? "—" : formatFuelEfficiency(100 / lifetime.kmPerLiter);
  const intervalCount = intervals.length === 1 ? "1 completed interval" : `${intervals.length} completed intervals`;
  const recentFillUps = vehicleFillUps.slice(0, 3);
  const recentMarkup = recentFillUps.length
    ? recentFillUps.map((item) => `<li><div><strong>${formatVolume(item.liters)}</strong><span>${formatDate(item.date)} · ${item.fullTank ? "Full tank" : "Partial fill"}</span></div><span>${formatMoney(item.totalAmount)}</span></li>`).join("")
    : `<li class="recent-empty">Your recent fill-ups will appear here.</li>`;
  const vehicleExpenses = expenses.filter((item) => item.vehicleId === vehicle.id);
  const loggedCosts = vehicleFillUps.reduce((total, item) => total + item.totalAmount, 0) +
    vehicleExpenses.reduce((total, item) => total + item.amount, 0);
  const service = vehicleMaintenanceStatus(vehicle);
  const serviceSummary = service.remainingKm === null
    ? service.label
    : service.remainingKm <= 0
      ? `${service.label} · ${formatDistance(Math.abs(service.remainingKm))} overdue`
      : `${formatDistance(service.remainingKm)} remaining`;
  const trend = intervals.length >= 2 ? renderOverviewTrend(intervals) : "";

  return `<section class="overview-content" aria-labelledby="overview-vehicle-heading">
    <div class="overview-intro"><div><p class="eyebrow">YOUR VEHICLE</p><h2 id="overview-vehicle-heading">${escapeHtml(vehicle.name)}</h2><p class="muted">${escapeHtml(vehicle.type)} · ${vehicle.year} · ${powertrainLabels[vehicle.powertrain]}</p></div><button class="primary" data-action="add-fill-up" data-vehicle-id="${escapeHtml(vehicle.id)}">＋ Log fill-up</button></div>
    <div class="overview-layout">
      <div class="overview-main">
        <section class="panel economy-panel" aria-label="Fuel economy">
          <div class="overview-metrics"><div><p class="eyebrow">LIFETIME FUEL ECONOMY</p><strong class="economy-value">${economyValue}</strong><span class="completed-interval-count">${intervalCount}</span></div><div class="current-odometer"><span>Current odometer</span><strong>${formatDistance(currentOdometerKm(vehicle, fillUps, chargingSessions))}</strong></div></div>
          ${latest ? `<div class="latest-interval"><div><p class="eyebrow">LATEST COMPLETED INTERVAL</p><strong class="latest-interval-value">${formatFuelEfficiency(100 / latest.kmPerLiter)}</strong><span>${formatDistance(latest.distanceKm)} · ${formatVolume(latest.liters)}</span></div><div class="latest-interval-date">${latestFillUp ? formatDate(latestFillUp.date) : ""}</div>${comparison}</div>` : `<p class="economy-guidance">${economyGuidance}</p>`}
          ${trend}
        </section>
        <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">FUEL HISTORY</p><h2>Recent fill-ups</h2></div><button class="edit" data-tab="fuel">View fuel history</button></div><ul class="recent-fill-ups">${recentMarkup}</ul></section>
      </div>
      <aside class="overview-support" aria-label="Vehicle cost and service context">
        <section class="panel support-card"><div><p class="eyebrow">FUEL & EXPENSES</p><h2>Logged costs</h2><strong>${formatMoney(loggedCosts)}</strong><p class="muted">Fuel and expenses; service costs are tracked separately.</p></div><button class="edit" data-tab="costs">View costs</button></section>
        <section class="panel support-card"><div><p class="eyebrow">SERVICE</p><h2>Maintenance</h2><strong>${escapeHtml(serviceSummary)}</strong></div><button class="edit" data-tab="garage">View garage</button></section>
      </aside>
    </div>
  </section>`;
}

function overviewIntervalComparison(previous: FuelEconomyInterval, latest: FuelEconomyInterval): string {
  const change = ((latest.kmPerLiter - previous.kmPerLiter) / previous.kmPerLiter) * 100;
  const summary = change === 0
    ? "No change vs previous interval"
    : `Efficiency ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}% vs previous interval`;
  return `<p class="interval-comparison">${summary}</p>`;
}

function renderOverviewTrend(intervals: FuelEconomyInterval[]): string {
  const recentIntervals = intervals.slice(-6);
  const minimum = Math.min(...recentIntervals.map((item) => item.kmPerLiter));
  const range = Math.max(...recentIntervals.map((item) => item.kmPerLiter)) - minimum || 1;
  const points = recentIntervals.map((item, index) => {
    const x = 8 + (index / (recentIntervals.length - 1)) * 184;
    const y = 42 - ((item.kmPerLiter - minimum) / range) * 32;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const latest = recentIntervals[recentIntervals.length - 1];
  const previous = recentIntervals[recentIntervals.length - 2];
  return `<figure class="overview-trend"><svg viewBox="0 0 200 50" aria-hidden="true" focusable="false"><polyline points="${points}"/><circle cx="${points.split(" ").at(-1)?.split(",")[0]}" cy="${points.split(" ").at(-1)?.split(",")[1]}" r="3"/></svg><figcaption><span>Recent fuel economy</span><strong>${recentIntervals.length} completed intervals · ${formatFuelEfficiency(100 / latest.kmPerLiter)} latest · ${overviewIntervalComparisonText(previous, latest)}</strong></figcaption></figure>`;
}

function overviewIntervalComparisonText(previous: FuelEconomyInterval, latest: FuelEconomyInterval): string {
  const change = ((latest.kmPerLiter - previous.kmPerLiter) / previous.kmPerLiter) * 100;
  return change === 0
    ? "no change from previous"
    : `${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}% from previous`;
}

function renderInsights(): string {
  const summary = deriveAnalytics(currentLocalData(), preferences);
  const dueMaintenance = vehicles.filter((vehicle) => {
    const status = vehicleMaintenanceStatus(vehicle);
    return status.remainingKm !== null && status.remainingKm <= 0;
  }).length;
  const trend = summary.monthlyTrend.map(({ month, total }) => {
    const maximum = Math.max(1, ...summary.monthlyTrend.map((item) => item.total ?? 0));
    const width = total === null ? 0 : (total / maximum) * 100;
    return `<div class="trend-row"><span>${escapeHtml(month)}</span><div class="trend-track"><i style="width:${width}%"></i></div><strong>${formatNullableMoney(total)}</strong></div>`;
  }).join("");
  const categories = summary.categorySpend.length
    ? `<div class="category-grid">${summary.categorySpend.map((item) => `<article class="stat-card"><strong>${formatNullableMoney(item.total)}</strong><span>${escapeHtml(item.category)}</span></article>`).join("")}</div>`
    : `<p class="muted">Not enough data yet. Category spend appears as you add records.</p>`;
  const comparisons = summary.vehicleComparison.length
    ? `<div class="cards">${summary.vehicleComparison.map((item) => `<article class="card comparison-card"><div><h3>${escapeHtml(item.vehicleName)}</h3><p>${item.distanceKm === null ? "—" : formatDistance(item.distanceKm)} driven · ${formatNullableMoney(item.totalCost)} total</p><p>${item.fuelEfficiencyL100Km === null ? "Fuel —" : `Fuel ${formatFuelEfficiency(item.fuelEfficiencyL100Km)}`} · ${item.energyEfficiencyKwhPer100Km === null ? "Energy —" : `Energy ${formatEnergyEfficiency(item.energyEfficiencyKwhPer100Km)}`}</p></div><span class="badge">${item.costPerKm === null ? "Not enough data" : `${formatMoney(item.costPerKm)}/${preferences.distanceUnit}`}</span><button class="edit compact-button" data-action="view-vehicle-overview" data-vehicle-id="${escapeHtml(item.vehicleId)}" aria-label="Open ${escapeHtml(item.vehicleName)} overview">Open overview</button></article>`).join("")}</div>`
    : `<p class="muted">Add a car to compare vehicles.</p>`;
  const notices = [
    summary.currencyNotice,
    summary.fuelEfficiencyL100Km === null && fillUps.length ? "Not enough data for fuel efficiency. Record two full-tank readings with a positive distance." : null,
    summary.energyEfficiencyKwhPer100Km === null && chargingSessions.length ? "Not enough data for charging efficiency. Record sessions at two distinct odometer readings." : null,
    summary.costPerKm === null ? vehicles.some((vehicle) => vehicle.powertrain === "plug-in-hybrid")
      ? "Not enough data for cost per distance; plug-in hybrid fuel and charging distances may overlap and are not combined."
      : "Not enough data for cost per distance; a complete fuel or charging interval is needed." : null,
  ].filter(Boolean).map((notice) => `<p class="muted sufficiency">${escapeHtml(notice!)}</p>`).join("");
  const totalDistance = summary.distanceKm === null || !summary.distanceKm ? "—" : formatDistance(summary.distanceKm);
  const fuelCard = summary.fuelEfficiencyL100Km === null ? "—" : formatFuelEfficiency(summary.fuelEfficiencyL100Km);
  const energyCard = summary.energyEfficiencyKwhPer100Km === null ? "—" : formatEnergyEfficiency(summary.energyEfficiencyKwhPer100Km);
  return `<div class="hero stats-hero"><div><p class="eyebrow">LOCAL INSIGHTS</p><h2>Know what your records are saying</h2><p class="muted">Calculated on this device from complete intervals only. Maintenance remains separate from expense totals and is included in TCO.</p></div><div class="card-actions"><button class="secondary compact-button" data-tab="fuel">View fuel</button><button class="secondary compact-button" data-tab="costs">View costs</button></div></div>${notices ? `<aside class="panel data-notices" aria-label="Data sufficiency">${notices}</aside>` : ""}<div class="stats-grid">${statCard("⛽", String(fillUps.length), "Fill-ups logged")}${statCard("▣", String(expenses.length), "Expenses logged")}${statCard("Σ", formatNullableMoney(summary.totalCost), "Total costs")}${statCard("▦", formatNullableMoney(summary.currentMonthCost), "This month")}${statCard("◒", fuelCard, "Fuel efficiency")}${statCard("⚡", energyCard, "Energy efficiency")}${statCard("↗", totalDistance, "Measured distance")}${statCard("⌁", summary.costPerKm === null ? "—" : `${formatMoney(summary.costPerKm)}/${preferences.distanceUnit}`, "Cost per distance")}${statCard("🔧", String(dueMaintenance), "Services due")}</div><section class="panel analytics-section"><h2>Monthly cost trend</h2>${trend || `<p class="muted">Not enough data to show a trend.</p>`}</section><section class="panel analytics-section"><h2>Spend by category</h2>${categories}</section><section class="panel analytics-section"><h2>Vehicle comparison</h2>${comparisons}</section><section class="panel analytics-section"><h2>Total cost of ownership</h2><p class="muted">${summary.tcoEstimate === null ? "Not enough data for a TCO estimate. Enable TCO for a vehicle and record a complete distance interval plus related costs." : `${formatMoney(summary.tcoEstimate)} per ${preferences.distanceUnit} across vehicles included in TCO.`}</p></section><div class="panel insight"><h2>Next best action</h2><p class="muted">${!vehicles.length ? "Add your first car to begin connecting fuel, expenses, and maintenance." : !fillUps.length && !chargingSessions.length ? "Log fuel or charging records to start measuring efficiency." : dueMaintenance ? "A vehicle has reached its maintenance threshold. Review the Garage tab for the next service kilometre." : "Keep recording complete intervals and costs to make lifetime metrics more useful."}</p><button class="secondary compact-button" data-tab="${!vehicles.length ? "garage" : !fillUps.length && !chargingSessions.length ? "fuel" : dueMaintenance ? "garage" : "costs"}">${!vehicles.length ? "Add a car" : !fillUps.length && !chargingSessions.length ? "Add fuel record" : dueMaintenance ? "Review maintenance" : "Add an expense"}</button></div>`;
}

function statCard(icon: string, value: string, label: string): string { return `<article class="stat-card"><span class="stat-icon">${icon}</span><strong>${value}</strong><span>${label}</span></article>`; }
function renderFilteredRecords(kind: keyof typeof filters, value: string): void { filters[kind] = value; render(); }

function vehicleMaintenanceStatus(vehicle: Vehicle): ReturnType<typeof maintenanceStatus> {
  const latest = maintenanceRecords
    .filter((record) => record.vehicleId === vehicle.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.odometerKm - a.odometerKm)[0];
  if (!latest) return maintenanceStatus(vehicle);
  return maintenanceStatus({
    ...vehicle,
    currentOdometerKm: Math.max(vehicle.currentOdometerKm, latest.odometerKm),
    latestMaintenanceOdometerKm: latest.odometerKm,
    latestMaintenanceDate: latest.date,
  });
}

function containModalFocus(modal: HTMLElement): () => void {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusableElements = () => [...modal.querySelectorAll<HTMLElement>(focusableSelector)];
  const close = () => {
    modal.remove();
    if (opener?.isConnected) opener.focus();
  };
  modal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const elements = focusableElements();
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (!first || !last) {
      event.preventDefault();
    } else if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });
  focusableElements()[0]?.focus();
  return close;
}

function showVehicleForm(vehicleId?: string): void {
  const existing = vehicles.find((vehicle) => vehicle.id === vehicleId);
  app.querySelector(".modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", `${existing ? "Edit" : "Add"} car`);
  modal.innerHTML = `<form class="form panel"><div class="form-header"><div><p class="eyebrow">${existing ? "EDIT CAR" : "NEW CAR"}</p><h2>${existing ? "Edit car" : "Add a car"}</h2></div><button type="button" class="close" aria-label="Close">×</button></div><label>Name<input name="name" required value="${escapeHtml(existing?.name ?? "")}" placeholder="e.g. Daily driver"></label><label>Type<input name="type" required value="${escapeHtml(existing?.type ?? "")}" placeholder="e.g. Toyota Corolla"></label><label>Year<input name="year" required type="number" min="1886" max="${new Date().getFullYear() + 1}" value="${existing?.year ?? new Date().getFullYear()}"></label><label>Drive type<select name="powertrain">${Object.entries(powertrainLabels).map(([value, label]) => `<option value="${value}" ${existing?.powertrain === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><label>Current odometer (${preferences.distanceUnit})<input name="currentOdometerKm" type="number" min="0" step="any" value="${existing ? formatDistanceInput(currentOdometerKm(existing, fillUps, chargingSessions)) : 0}"></label><fieldset><legend>Latest oil service (optional)</legend><label>Service odometer (${preferences.distanceUnit})<input name="latestMaintenanceOdometerKm" type="number" min="0" step="any" value="${existing?.latestMaintenanceOdometerKm === null || existing?.latestMaintenanceOdometerKm === undefined ? "" : formatDistanceInput(existing.latestMaintenanceOdometerKm)}"></label><label>Service date<input name="latestMaintenanceDate" type="date" value="${existing?.latestMaintenanceDate ?? ""}"></label><label>Oil type<select name="oilType"><option value="">Not specified</option>${Object.entries(oilTypeLabels).map(([value, label]) => `<option value="${value}" ${existing?.oilType === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><p class="muted">Next service is suggested after 5,000 km from this service.</p></fieldset><label>Notes<textarea name="notes" rows="3" placeholder="Optional notes">${escapeHtml(existing?.notes ?? "")}</textarea></label><label class="toggle"><input name="tcoEnabled" type="checkbox" ${existing?.tcoEnabled ? "checked" : ""}> Include in TCO calculations</label><p class="error" data-error></p><button class="primary" type="submit">Save car</button></form>`;
  document.body.append(modal);
  const close = containModalFocus(modal);
  modal.querySelector<HTMLButtonElement>(".close")?.addEventListener("click", close);
  modal.querySelector("form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const maintenanceKm = String(form.get("latestMaintenanceOdometerKm") ?? "");
    const oilValue = String(form.get("oilType") ?? "");
    const input: VehicleInput = { name: String(form.get("name") ?? ""), type: String(form.get("type") ?? ""), year: Number(form.get("year")), notes: String(form.get("notes") ?? ""), powertrain: String(form.get("powertrain")) as Powertrain, tcoEnabled: form.get("tcoEnabled") === "on", currentOdometerKm: toCanonicalDistance(Number(form.get("currentOdometerKm") ?? 0)), latestMaintenanceOdometerKm: maintenanceKm ? toCanonicalDistance(Number(maintenanceKm)) : null, latestMaintenanceDate: String(form.get("latestMaintenanceDate") ?? "") || null, oilType: oilValue && isOilType(oilValue) ? oilValue : null };
    try {
      const saved = createVehicle(input, existing?.id);
      const nextVehicles = existing ? vehicles.map((item) => item.id === existing.id ? { ...saved, createdAt: existing.createdAt } : item) : [saved, ...vehicles];
      await commitData({ vehicles: syncVehicleOdometers(nextVehicles, fillUps, chargingSessions), fillUps, expenses, chargingSessions, maintenanceRecords });
      close();
      render();
      app.querySelector<HTMLHeadingElement>("h1")?.focus();
    } catch (error) { modal.querySelector<HTMLElement>("[data-error]")!.textContent = error instanceof Error ? error.message : "Unable to save car."; }
  });
}

async function deleteVehicle(id: string): Promise<void> {
  const vehicle = vehicles.find((item) => item.id === id);
  const recordCount = fillUps.filter((item) => item.vehicleId === id).length +
    expenses.filter((item) => item.vehicleId === id).length +
    chargingSessions.filter((item) => item.vehicleId === id).length +
    maintenanceRecords.filter((item) => item.vehicleId === id).length;
  if (!vehicle || !window.confirm(`Delete "${vehicle.name}" and its ${recordCount} linked fill-up, expense, charging, and maintenance record(s)? This removes them from this device.`)) return;
  try {
    await commitData({
      vehicles: vehicles.filter((item) => item.id !== id),
      fillUps: fillUps.filter((item) => item.vehicleId !== id),
      expenses: expenses.filter((item) => item.vehicleId !== id),
      chargingSessions: chargingSessions.filter((item) => item.vehicleId !== id),
      maintenanceRecords: maintenanceRecords.filter((item) => item.vehicleId !== id),
    });
  } catch (error) {
    window.alert(error instanceof Error ? error.message : "The car could not be deleted.");
    return;
  }
  render();
}

async function deleteRecord(kind: "fill-ups" | "expenses" | "charging" | "maintenance", id: string): Promise<void> {
  const label = kind === "fill-ups" ? "fill-up" : kind === "expenses" ? "expense" : kind === "charging" ? "charging session" : "maintenance record";
  const impact = kind === "fill-ups" || kind === "charging"
    ? "This can change fuel economy and the car's recorded odometer."
    : kind === "expenses"
      ? "This changes the expense category and cost totals."
      : kind === "maintenance"
        ? "This can change the car's next-service status."
        : "This removes the charging history entry.";
  if (!window.confirm(`Delete this ${label}? ${impact} This removes the local record.`)) return;
  const nextFillUps = kind === "fill-ups" ? fillUps.filter((item) => item.id !== id) : fillUps;
  const nextExpenses = kind === "expenses" ? expenses.filter((item) => item.id !== id) : expenses;
  const nextChargingSessions = kind === "charging" ? chargingSessions.filter((item) => item.id !== id) : chargingSessions;
  const nextMaintenanceRecords = kind === "maintenance" ? maintenanceRecords.filter((item) => item.id !== id) : maintenanceRecords;
  const nextVehicles = kind === "fill-ups" || kind === "charging"
    ? syncVehicleOdometers(vehicles, nextFillUps, nextChargingSessions)
    : vehicles;
  try {
    await commitData({ vehicles: nextVehicles, fillUps: nextFillUps, expenses: nextExpenses, chargingSessions: nextChargingSessions, maintenanceRecords: nextMaintenanceRecords });
  } catch (error) {
    window.alert(error instanceof Error ? error.message : "The record could not be deleted.");
    return;
  }
  render();
}

function vehicleOptions(selectedId?: string): string {
  return vehicles.map((vehicle) => `<option value="${escapeHtml(vehicle.id)}" ${selectedId === vehicle.id ? "selected" : ""}>${escapeHtml(vehicle.name)}</option>`).join("");
}

function showFillUpForm(id?: string, vehicleId?: string): void {
  const existing = fillUps.find((item) => item.id === id);
  showRecordForm("fill-ups", `<label>Car<select name="vehicleId">${vehicleOptions(existing?.vehicleId ?? vehicleId)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (${preferences.distanceUnit})<input name="odometerKm" type="number" min="0" step="any" required value="${existing?.odometerKm === undefined ? "" : formatDistanceInput(existing.odometerKm)}"></label><label>${preferences.volumeUnit === "gal" ? "Gallons (US)" : "Litres"}<input name="liters" type="number" min="0.01" step="0.01" required value="${existing?.liters === undefined ? "" : formatVolumeInput(existing.liters)}"></label><label>Total paid (${preferences.currency})<input name="totalAmount" type="number" min="0" step="0.01" required value="${existing?.totalAmount ?? ""}"></label><label class="toggle"><input name="fullTank" type="checkbox" ${existing?.fullTank !== false ? "checked" : ""}> Full tank</label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showExpenseForm(id?: string, vehicleId?: string): void {
  const existing = expenses.find((item) => item.id === id);
  showRecordForm("expenses", `<label>Car<select name="vehicleId">${vehicleOptions(existing?.vehicleId ?? vehicleId)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Category<select name="category">${["Maintenance", "Repair", "Insurance", "Registration", "Parking", "Other"].map((item) => `<option ${existing?.category === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Amount (${preferences.currency})<input name="amount" type="number" min="0" step="0.01" required value="${existing?.amount ?? ""}"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showChargingForm(id?: string, vehicleId?: string): void {
  const existing = chargingSessions.find((item) => item.id === id);
  const compatibleVehicles = vehicles.filter((vehicle) => vehicle.powertrain === "plug-in-hybrid" || vehicle.powertrain === "electric");
  if (!compatibleVehicles.length) return;
  const selectedVehicle = existing?.vehicleId ?? vehicleId;
  const options = compatibleVehicles.map((vehicle) => `<option value="${escapeHtml(vehicle.id)}" ${selectedVehicle === vehicle.id ? "selected" : ""}>${escapeHtml(vehicle.name)}</option>`).join("");
  const defaultVehicle = compatibleVehicles.find((vehicle) => vehicle.id === selectedVehicle) ?? compatibleVehicles[0];
  showRecordForm("charging", `<label>Car<select name="vehicleId" required>${options}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (${preferences.distanceUnit})<input name="odometerKm" type="number" min="0" step="any" required value="${formatDistanceInput(existing?.odometerKm ?? currentOdometerKm(defaultVehicle, fillUps, chargingSessions))}"></label><label>Energy (kWh)<input name="kWh" type="number" min="0.01" step="0.01" required value="${existing?.kWh ?? ""}"></label><label>Total paid (${preferences.currency})<input name="totalAmount" type="number" min="0" step="0.01" required value="${existing?.totalAmount ?? ""}"></label><label>Charger type<select name="chargerType">${["home", "public", "destination"].map((item) => `<option value="${item}" ${existing?.chargerType === item ? "selected" : ""}>${item[0].toUpperCase()}${item.slice(1)}</option>`).join("")}</select></label><label>Location<input name="location" value="${escapeHtml(existing?.location ?? "")}" placeholder="Optional"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showMaintenanceForm(id?: string, vehicleId?: string): void {
  const existing = maintenanceRecords.find((item) => item.id === id);
  const selectedVehicle = existing?.vehicleId ?? vehicleId;
  const defaultVehicle = vehicles.find((vehicle) => vehicle.id === selectedVehicle) ?? vehicles[0];
  showRecordForm("maintenance", `<label>Car<select name="vehicleId" required>${vehicleOptions(selectedVehicle)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (${preferences.distanceUnit})<input name="odometerKm" type="number" min="0" step="any" required value="${formatDistanceInput(existing?.odometerKm ?? currentOdometerKm(defaultVehicle, fillUps, chargingSessions))}"></label><label>Category<input name="category" required value="${escapeHtml(existing?.category ?? "")}" placeholder="e.g. Oil change"></label><label>Cost (${preferences.currency})<input name="cost" type="number" min="0" step="0.01" required value="${existing?.cost ?? ""}"></label><label>Provider<input name="provider" value="${escapeHtml(existing?.provider ?? "")}" placeholder="Optional"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showRecordForm(kind: "fill-ups" | "expenses" | "charging" | "maintenance", fields: string, recordId?: string): void {
  const title = kind === "fill-ups" ? "fill-up" : kind === "expenses" ? "expense" : kind === "charging" ? "charging session" : "maintenance record";
  const verb = recordId ? "Edit" : "Add";
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", `${verb} ${title}`);
  modal.innerHTML = `<form class="form panel"><div class="form-header"><div><p class="eyebrow">${verb.toUpperCase()} ${title.toUpperCase()}</p><h2>${verb} ${title}</h2></div><button type="button" class="close" aria-label="Close">×</button></div>${fields}<p class="error" data-error></p><button class="primary" type="submit">Save ${title}</button></form>`;
  document.body.append(modal);
  const close = containModalFocus(modal);
  modal.querySelector<HTMLButtonElement>(".close")?.addEventListener("click", close);
  modal.querySelector("form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    try {
      if (kind === "fill-ups") {
        const item = createFillUp({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: toCanonicalDistance(Number(form.get("odometerKm"))), liters: toCanonicalVolume(Number(form.get("liters"))), totalAmount: Number(form.get("totalAmount")), fullTank: form.get("fullTank") === "on", notes: String(form.get("notes") ?? "") }, recordId);
        const nextFillUps = recordId ? fillUps.map((record) => record.id === recordId ? item : record) : [item, ...fillUps];
        await commitData({ vehicles: syncVehicleOdometers(vehicles, nextFillUps, chargingSessions), fillUps: nextFillUps, expenses, chargingSessions, maintenanceRecords });
      } else if (kind === "expenses") {
        const item = createExpense({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), category: String(form.get("category")), amount: Number(form.get("amount")), notes: String(form.get("notes") ?? "") }, recordId);
        const nextExpenses = recordId ? expenses.map((record) => record.id === recordId ? item : record) : [item, ...expenses];
        await commitData({ vehicles, fillUps, expenses: nextExpenses, chargingSessions, maintenanceRecords });
      } else if (kind === "charging") {
        const item = createChargingSession({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: toCanonicalDistance(Number(form.get("odometerKm"))), kWh: Number(form.get("kWh")), totalAmount: Number(form.get("totalAmount")), chargerType: String(form.get("chargerType")) as ChargingSession["chargerType"], location: String(form.get("location") ?? ""), notes: String(form.get("notes") ?? "") }, recordId);
        const nextChargingSessions = recordId ? chargingSessions.map((record) => record.id === recordId ? item : record) : [item, ...chargingSessions];
        await commitData({ vehicles: syncVehicleOdometers(vehicles, fillUps, nextChargingSessions), fillUps, expenses, chargingSessions: nextChargingSessions, maintenanceRecords });
      } else {
        const item = createMaintenanceRecord({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: toCanonicalDistance(Number(form.get("odometerKm"))), category: String(form.get("category")), cost: Number(form.get("cost")), provider: String(form.get("provider") ?? ""), notes: String(form.get("notes") ?? "") }, recordId);
        const nextMaintenanceRecords = recordId ? maintenanceRecords.map((record) => record.id === recordId ? item : record) : [item, ...maintenanceRecords];
        await commitData({ vehicles, fillUps, expenses, chargingSessions, maintenanceRecords: nextMaintenanceRecords });
      }
      close(); render();
      app.querySelector<HTMLHeadingElement>("h1")?.focus();
    } catch (error) { modal.querySelector<HTMLElement>("[data-error]")!.textContent = error instanceof Error ? error.message : "Unable to save record."; }
  });
}

function chooseImport(format: "json" | "csv"): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = format === "json" ? ".json,application/json" : ".csv,text/csv";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (format === "csv") {
        const importedVehicles = vehiclesFromCsv(text);
        const replacements = importedVehicles.filter((incoming) => vehicles.some((existing) => existing.id === incoming.id)).length;
        window.alert(`Import preview: ${importedVehicles.length} valid, ${replacements} replacements, 0 skipped, 0 invalid.`);
        if (replacements > 0 && typeof window.confirm === "function" &&
            !window.confirm(`Replace ${replacements} existing vehicle${replacements === 1 ? "" : "s"} with the imported data?`)) return;
        const nextVehicles = [...importedVehicles, ...vehicles.filter((existing) => !importedVehicles.some((item) => item.id === existing.id))];
        await commitData({ vehicles: nextVehicles, fillUps, expenses, chargingSessions, maintenanceRecords });
      } else {
        const preview = previewJsonBackup(text, currentLocalData());
        window.alert(`Import preview: ${preview.validCount} valid, ${preview.replacementCount} replacements, ${preview.skippedCount} skipped, ${preview.invalidCount} invalid.${preview.errors.length ? ` ${preview.errors.join(" ")}` : ""}`);
        if (preview.invalidCount > 0) return;
        if (preview.replacementCount > 0 && typeof window.confirm === "function" &&
            !window.confirm(`Replace ${preview.replacementCount} existing record${preview.replacementCount === 1 ? "" : "s"} with imported data?`)) return;
        const imported = parseBackup(text);
        await commitData(mergeImportedData(currentLocalData(), imported));
      }
      render();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "The selected file could not be imported.");
    }

  };
  input.click();
}

function chooseRecordImport(kind: "fill-ups" | "expenses" | "charging" | "maintenance"): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".csv,text/csv";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const importedFillUps = kind === "fill-ups" ? fillUpsFromCsv(await file.text()) : [];
      const importedExpenses = kind === "expenses" ? expensesFromCsv(await file.text()) : [];
      const importedCharging = kind === "charging" ? chargingSessionsFromCsv(await file.text()) : [];
      const importedMaintenance = kind === "maintenance" ? maintenanceRecordsFromCsv(await file.text()) : [];
      const imported = kind === "fill-ups" ? importedFillUps : kind === "expenses" ? importedExpenses : kind === "charging" ? importedCharging : importedMaintenance;
      if (imported.some((item) => !vehicles.some((vehicle) => vehicle.id === item.vehicleId))) throw new Error("CSV contains records for vehicles that are not in this device's local data.");
      if (kind === "charging" && importedCharging.some((item) => {
        const powertrain = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.powertrain;
        return powertrain !== "plug-in-hybrid" && powertrain !== "electric";
      })) throw new Error("Charging sessions are only valid for plug-in-hybrid or electric vehicles.");
      const replacements = kind === "fill-ups" ? importedFillUps.filter((incoming) => fillUps.some((existing) => existing.id === incoming.id)).length :
        kind === "expenses" ? importedExpenses.filter((incoming) => expenses.some((existing) => existing.id === incoming.id)).length :
        kind === "charging" ? importedCharging.filter((incoming) => chargingSessions.some((existing) => existing.id === incoming.id)).length :
        importedMaintenance.filter((incoming) => maintenanceRecords.some((existing) => existing.id === incoming.id)).length;
      window.alert(`Import preview: ${imported.length} valid, ${replacements} replacements, 0 skipped, 0 invalid.`);
      if (replacements > 0 && typeof window.confirm === "function" &&
          !window.confirm(`Replace ${replacements} existing record${replacements === 1 ? "" : "s"} with the imported data?`)) return;
      const nextFillUps = kind === "fill-ups" ? [...importedFillUps, ...fillUps.filter((item) => !importedFillUps.some((incoming) => incoming.id === item.id))] : fillUps;
      const nextExpenses = kind === "expenses" ? [...importedExpenses, ...expenses.filter((item) => !importedExpenses.some((incoming) => incoming.id === item.id))] : expenses;
      const nextCharging = kind === "charging" ? [...importedCharging, ...chargingSessions.filter((item) => !importedCharging.some((incoming) => incoming.id === item.id))] : chargingSessions;
      const nextMaintenance = kind === "maintenance" ? [...importedMaintenance, ...maintenanceRecords.filter((item) => !importedMaintenance.some((incoming) => incoming.id === item.id))] : maintenanceRecords;
      await commitData({ vehicles: syncVehicleOdometers(vehicles, nextFillUps, nextCharging), fillUps: nextFillUps, expenses: nextExpenses, chargingSessions: nextCharging, maintenanceRecords: nextMaintenance });
      render();
    } catch (error) { window.alert(error instanceof Error ? error.message : "The selected CSV could not be imported."); }
  };
  input.click();
}

function formatMoney(value: number): string {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: preferences.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value); }
  catch { return `${preferences.currency} ${value.toFixed(2)}`; }
}
function formatNullableMoney(value: number | null): string { return value === null ? "—" : formatMoney(value); }
function formatDistance(km: number): string {
  return `${convertDistance(km, preferences.distanceUnit).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${preferences.distanceUnit}`;
}
function formatDistanceInput(km: number): string { return String(Number(convertDistance(km, preferences.distanceUnit).toFixed(6))); }
function toCanonicalDistance(distance: number): number { return Math.round(preferences.distanceUnit === "mi" ? distance * 1.609344 : distance); }
function formatVolume(liters: number): string {
  return `${convertVolume(liters, preferences.volumeUnit).toFixed(1)} ${preferences.volumeUnit === "gal" ? "gal" : "L"}`;
}
function formatVolumeInput(liters: number): string { return String(Number(convertVolume(liters, preferences.volumeUnit).toFixed(2))); }
function toCanonicalVolume(volume: number): number { return preferences.volumeUnit === "gal" ? volume * 3.785411784 : volume; }
function formatFuelEfficiency(l100km: number): string {
  const suffix = preferences.efficiencyUnit === "l100km" ? "L/100 km" : preferences.efficiencyUnit === "kmL" ? "km/L" : "mpg";
  return `${convertEfficiency(l100km, preferences.efficiencyUnit).toFixed(1)} ${suffix}`;
}
function formatEnergyEfficiency(kwh100km: number): string {
  const suffix = preferences.energyUnit === "miKwh" ? "mi/kWh" : "kWh/100 km";
  return `${convertEnergyEfficiency(kwh100km, preferences.energyUnit).toFixed(1)} ${suffix}`;
}
function formatDate(value: string): string { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`)); }
function tabLabel(tab: Tab): string {
  return ({ overview: "Overview", fuel: "Fuel", garage: "Garage", insights: "Insights", settings: "Settings" })[tab];
}
function tabIcon(tab: PrimaryTab): string {
  const paths: Record<PrimaryTab, string> = {
    overview: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    fuel: '<path d="M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M4 21h13M8 7h5M16 8h2l2 2v6a2 2 0 0 0 4 0v-5l-3-3"/>',
    garage: '<path d="m3 11 1.7-5.2A2 2 0 0 1 6.6 4h10.8a2 2 0 0 1 1.9 1.8L21 11v8h-3v-3H6v3H3zM4 11h16M7 12.5h.01M17 12.5h.01"/>',
    insights: '<path d="M4 19V5M4 19h17M8 15v-4M13 15V7M18 15v-7"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[tab]}</svg>`;
}
function profileIcon(): string {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
}
function escapeHtml(value: string): string {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

void initialize();
