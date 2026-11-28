import "./styles.css";
import { parseBackup, serializeBackup, type LocalData } from "./backup";
import { averageConsumption, costsForMonth, createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle, currentOdometerKm, expensesFromCsv, expensesToCsv, fillUpsFromCsv, fillUpsToCsv, isOilType, lifetimeMetrics, maintenanceStatus, oilTypeLabels, powertrainLabels, syncVehicleOdometers, totalCost, type ChargingSession, type Expense, type FillUp, type MaintenanceRecord, type Powertrain, type Vehicle, vehiclesFromCsv, vehiclesToCsv, type VehicleInput } from "./core";
import { loadDatabase, saveDatabase } from "./storage";

type Tab = "fill-ups" | "expenses" | "stats" | "cars" | "settings";
let activeTab: Tab = "cars";
let fillUps: FillUp[] = [];
let expenses: Expense[] = [];
let chargingSessions: ChargingSession[] = [];
let maintenanceRecords: MaintenanceRecord[] = [];
let vehicles: Vehicle[] = [];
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

async function commitData(data: LocalData): Promise<void> {
  await saveDatabase(data);
  vehicles = data.vehicles;
  fillUps = data.fillUps;
  expenses = data.expenses;
  chargingSessions = data.chargingSessions;
  maintenanceRecords = data.maintenanceRecords;
}

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Application root is missing.");
const app = root;

async function initialize(): Promise<void> {
  app.innerHTML = `<main class="shell"><section class="content"><div class="empty"><h2>Loading your local data</h2></div></section></main>`;
  try {
    const storedData = await loadDatabase();
    const nextFillUps = storedData.fillUps;
    const nextExpenses = storedData.expenses;
    const nextChargingSessions = storedData.chargingSessions;
    const nextMaintenanceRecords = storedData.maintenanceRecords;
    const storedVehicles = storedData.vehicles;
    const nextVehicles = syncVehicleOdometers(storedVehicles, nextFillUps);
    if (nextVehicles.some((vehicle, index) => vehicle.currentOdometerKm !== storedVehicles[index]?.currentOdometerKm)) {
      await saveDatabase({ vehicles: nextVehicles, fillUps: nextFillUps, expenses: nextExpenses, chargingSessions: nextChargingSessions, maintenanceRecords: nextMaintenanceRecords });
    }
    vehicles = nextVehicles;
    fillUps = nextFillUps;
    expenses = nextExpenses;
    chargingSessions = nextChargingSessions;
    maintenanceRecords = nextMaintenanceRecords;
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
  app.innerHTML = `
    <main class="shell">
      <header class="topbar"><div><p class="eyebrow">MY FUEL</p><h1>${activeTab === "cars" ? "Your cars" : tabLabel(activeTab)}</h1></div><button class="icon-button" aria-label="Export vehicles" data-action="export">⇩</button></header>
      <section class="content">${renderTab()}</section>
      <nav class="tabs" aria-label="Primary navigation">${(["fill-ups", "expenses", "stats", "cars", "settings"] as Tab[]).map((tab) => `<button class="${tab === activeTab ? "active" : ""}" data-tab="${tab}"><span>${tabIcon(tab)}</span>${tabLabel(tab)}</button>`).join("")}</nav>
    </main>`;
  app.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) => button.addEventListener("click", () => { activeTab = button.dataset.tab as Tab; render(); }));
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
  app.querySelector<HTMLButtonElement>("[data-action=export]")?.addEventListener("click", () => download("my-fuel-vehicles.csv", vehiclesToCsv(vehicles), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-fill-ups]")?.addEventListener("click", () => download("my-fuel-fill-ups.csv", fillUpsToCsv(fillUps), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=export-expenses]")?.addEventListener("click", () => download("my-fuel-expenses.csv", expensesToCsv(expenses), "text/csv"));
  app.querySelector<HTMLButtonElement>("[data-action=backup]")?.addEventListener("click", () => download("my-fuel-backup.json", serializeBackup({ vehicles, fillUps, expenses, chargingSessions, maintenanceRecords }), "application/json"));
  app.querySelectorAll<HTMLButtonElement>("[data-action=import]").forEach((button) => button.addEventListener("click", () => chooseImport(button.dataset.format as "json" | "csv")));
  app.querySelectorAll<HTMLButtonElement>("[data-action=import-records]").forEach((button) => button.addEventListener("click", () => chooseRecordImport(button.dataset.recordType as "fill-ups" | "expenses")));
}

function renderTab(): string {
  if (activeTab === "fill-ups") return renderFuelTab();
  if (activeTab === "expenses") return renderExpenses();
  if (activeTab === "stats") return renderStats();
  if (activeTab === "cars") return renderCars();
  if (activeTab === "settings") return `<div class="panel"><h2>Privacy & data</h2><p class="muted">No account, analytics, or server-side records. Export or restore a portable file whenever you want.</p><button class="secondary" data-action="backup">Create JSON backup</button><button class="secondary" data-action="import" data-format="json">Restore JSON backup</button><button class="secondary" data-action="export">Export vehicles as CSV</button><button class="secondary" data-action="import" data-format="csv">Import vehicles from CSV</button><button class="secondary" data-action="export-fill-ups">Export fill-ups as CSV</button><button class="secondary" data-action="import-records" data-record-type="fill-ups">Import fill-ups from CSV</button><button class="secondary" data-action="export-expenses">Export expenses as CSV</button><button class="secondary" data-action="import-records" data-record-type="expenses">Import expenses from CSV</button></div>`;
  return `<div class="empty"><div class="empty-icon">${tabIcon(activeTab)}</div><h2>${tabLabel(activeTab)} is ready</h2><p>Add a car first, then this area will show your local records and insights.</p><button class="primary" data-tab="cars">Go to Cars</button></div>`;
}

function renderCars(): string {
  const vehiclesMarkup = vehicles.length ? `<div class="cards">${vehicles.map((v) => {
    const maintenance = vehicleMaintenanceStatus(v);
    const metrics = lifetimeMetrics(fillUps, v.id);
    const carFillUps = fillUps.filter((item) => item.vehicleId === v.id).length;
    const carExpenses = expenses.filter((item) => item.vehicleId === v.id).length;
    const dueLabel = maintenance.remainingKm !== null && maintenance.remainingKm <= 0 ? "Due" : maintenance.nextDueKm ? maintenance.nextDueKm.toLocaleString() : "—";
    return `<article class="card vehicle-card"><div class="vehicle-main"><div class="vehicle-title"><span class="vehicle-mark">🚙</span><div><h2>${escapeHtml(v.name)}</h2><p>${escapeHtml(v.type)} · ${v.year}</p></div></div><div class="vehicle-metrics"><span><strong>${currentOdometerKm(v, fillUps).toLocaleString()}</strong> km</span><span><strong>${metrics.kmPerLiter ? metrics.kmPerLiter.toFixed(1) : "—"}</strong> km/L</span><span><strong>${dueLabel}</strong> service</span></div><p class="maintenance">${v.oilType ? `${oilTypeLabels[v.oilType] ?? escapeHtml(v.oilType)} oil · ${maintenance.label}` : maintenance.label}</p></div><div class="vehicle-footer"><span class="badge">${powertrainLabels[v.powertrain]}</span><span class="record-count">${carFillUps} fill-ups · ${carExpenses} expenses</span><div class="card-actions"><button class="edit" data-action="add-fill-up" data-vehicle-id="${escapeHtml(v.id)}">＋ Fuel</button><button class="edit" data-action="add-expense" data-vehicle-id="${escapeHtml(v.id)}">＋ Cost</button><button class="edit" data-action="add-maintenance" data-vehicle-id="${escapeHtml(v.id)}">＋ Service</button><button class="edit" data-edit-vehicle="${escapeHtml(v.id)}" aria-label="Edit ${escapeHtml(v.name)}">Edit</button><button class="delete" data-delete-id="${escapeHtml(v.id)}" aria-label="Delete ${escapeHtml(v.name)}">×</button></div></div></article>`;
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
  if (!vehicles.length) return `<div class="empty"><div class="empty-icon">⛽</div><h2>Connect a car first</h2><p>Add your vehicle once, then every fuel entry and charging session stays linked to it.</p><button class="primary" data-action="add-car">Add car</button><button class="secondary" data-tab="cars">View cars</button></div>`;
  const records = fillUps
    .filter((item) => !filters.fillUpsVehicle || item.vehicleId === filters.fillUpsVehicle)
    .filter((item) => !filters.fillUpsMonth || item.date.slice(0, 7) === filters.fillUpsMonth)
    .sort((a, b) => b.date.localeCompare(a.date));
  const compatibleVehicles = vehicles.filter((vehicle) => vehicle.powertrain === "plug-in-hybrid" || vehicle.powertrain === "electric");
  const sessions = chargingSessions
    .filter((item) => !filters.chargingVehicle || item.vehicleId === filters.chargingVehicle)
    .filter((item) => !filters.chargingMonth || item.date.slice(0, 7) === filters.chargingMonth)
    .sort((a, b) => b.date.localeCompare(a.date));
  return `<section aria-labelledby="fuel-heading"><div class="section-heading"><div><p class="eyebrow">FUEL LOG</p><h2 id="fuel-heading">Fill-ups</h2><p class="muted">${records.length} fill-ups saved locally.</p></div><button class="primary" data-action="add-fill-up">＋ Add fill-up</button></div><div class="filters">${filterSelect("fillUpsVehicle", "Filter by car", `<option value="">All cars</option>${vehicleOptions(filters.fillUpsVehicle)}`, filters.fillUpsVehicle)}${filterSelect("fillUpsMonth", "Filter by period", monthOptions(fillUps, filters.fillUpsMonth), filters.fillUpsMonth)}</div>${records.length ? `<div class="cards">${records.map((record) => renderFillUpRecord(record)).join("")}</div>` : `<div class="empty compact"><h2>No fill-ups match these filters</h2><p>Add a fill-up to track your fuel history.</p></div>`}</section><section class="panel charging-log" aria-labelledby="charging-heading"><div class="section-heading"><div><p class="eyebrow">CHARGING LOG</p><h2 id="charging-heading">Charging sessions</h2><p class="muted">${chargingSessions.length} charging sessions saved locally.</p></div>${compatibleVehicles.length ? '<button class="primary" data-action="add-charging">＋ Add charging</button>' : ""}</div>${compatibleVehicles.length ? `<div class="filters">${filterSelect("chargingVehicle", "Filter by car", `<option value="">All compatible cars</option>${vehicleOptions(filters.chargingVehicle)}`, filters.chargingVehicle, compatibleVehicles)}${filterSelect("chargingMonth", "Filter by period", monthOptions(chargingSessions, filters.chargingMonth), filters.chargingMonth)}</div>${sessions.length ? `<div class="cards">${sessions.map((session) => renderChargingRecord(session)).join("")}</div>` : `<p class="muted">No charging sessions match these filters.</p>`}` : `<p class="muted">Charging is available for plug-in hybrid and electric vehicles. Add one to record charging sessions.</p>`}</section>`;
}

function renderExpenses(): string {
  if (!vehicles.length) return `<div class="empty"><div class="empty-icon">⚠</div><h2>Connect a car first</h2><p>Add your vehicle once, then every cost stays linked to it.</p><button class="primary" data-action="add-car">Add car</button><button class="secondary" data-tab="cars">View cars</button></div>`;
  const records = expenses
    .filter((item) => !filters.expensesVehicle || item.vehicleId === filters.expensesVehicle)
    .filter((item) => !filters.expensesMonth || item.date.slice(0, 7) === filters.expensesMonth)
    .filter((item) => !filters.expensesCategory || item.category === filters.expensesCategory)
    .sort((a, b) => b.date.localeCompare(a.date));
  const categoryTotals = new Map<string, number>();
  for (const expense of records) categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? 0) + expense.amount);
  const categorySummary = categoryTotals.size ? `<div class="category-grid">${[...categoryTotals].sort(([a], [b]) => a.localeCompare(b)).map(([category, amount]) => `<article class="stat-card"><strong>${formatMoney(amount)}</strong><span>${escapeHtml(category)}</span></article>`).join("")}</div>` : `<p class="muted">Categories appear here when you add expenses.</p>`;
  return `<section aria-labelledby="expenses-heading"><div class="section-heading"><div><p class="eyebrow">COST LOG</p><h2 id="expenses-heading">Expenses</h2><p class="muted">${records.length} expenses saved locally.</p></div><button class="primary" data-action="add-expense">＋ Add expense</button></div><section class="panel category-summary"><h2>Expense categories</h2>${categorySummary}</section><p class="muted maintenance-link">Maintenance is tracked separately in the service log; those records are not included in expense totals. <button class="edit" data-tab="cars">View maintenance log</button></p><div class="filters">${filterSelect("expensesVehicle", "Filter by car", `<option value="">All cars</option>${vehicleOptions(filters.expensesVehicle)}`, filters.expensesVehicle)}${filterSelect("expensesMonth", "Filter by period", monthOptions(expenses, filters.expensesMonth), filters.expensesMonth)}${filterSelect("expensesCategory", "Filter by category", categoryOptions(expenses, filters.expensesCategory), filters.expensesCategory)}</div>${records.length ? `<div class="cards">${records.map((record) => renderExpenseRecord(record)).join("")}</div>` : `<div class="empty compact"><h2>No expenses match these filters</h2><p>Add an expense or adjust the selected filters.</p></div>`}</section>`;
}

function renderFillUpRecord(item: FillUp): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${item.liters.toFixed(1)} L · ${formatMoney(item.totalAmount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${item.odometerKm.toLocaleString()} km</p></div><div class="card-actions"><button class="edit" data-edit-fill-up="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-fill-up="${escapeHtml(item.id)}" aria-label="Delete fill-up">×</button></div></article>`;
}

function renderExpenseRecord(item: Expense): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${escapeHtml(item.category)} · ${formatMoney(item.amount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)}</p></div><div class="card-actions"><button class="edit" data-edit-expense="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-expense="${escapeHtml(item.id)}" aria-label="Delete expense">×</button></div></article>`;
}

function renderChargingRecord(item: ChargingSession): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${item.kWh.toFixed(1)} kWh · ${formatMoney(item.totalAmount)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${item.odometerKm.toLocaleString()} km · ${escapeHtml(item.chargerType)}${item.location ? ` · ${escapeHtml(item.location)}` : ""}</p></div><div class="card-actions"><button class="edit" data-edit-charging="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-charging="${escapeHtml(item.id)}" aria-label="Delete charging session">×</button></div></article>`;
}

function renderMaintenanceRecord(item: MaintenanceRecord): string {
  const vehicleName = vehicles.find((vehicle) => vehicle.id === item.vehicleId)?.name ?? "Unknown car";
  return `<article class="card record"><div><h3>${escapeHtml(item.category)} · ${formatMoney(item.cost)}</h3><p>${formatDate(item.date)} · ${escapeHtml(vehicleName)} · ${item.odometerKm.toLocaleString()} km${item.provider ? ` · ${escapeHtml(item.provider)}` : ""}</p></div><div class="card-actions"><button class="edit" data-edit-maintenance="${escapeHtml(item.id)}">Edit</button><button class="delete" data-delete-maintenance="${escapeHtml(item.id)}" aria-label="Delete maintenance record">×</button></div></article>`;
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

function renderStats(): string {
  const consumption = averageConsumption(fillUps);
  const lifetime = lifetimeMetrics(fillUps);
  const today = new Date();
  const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const monthCosts = costsForMonth(fillUps, expenses, currentMonth);
  const dueMaintenance = vehicles.filter((vehicle) => {
    const status = vehicleMaintenanceStatus(vehicle);
    return status.remainingKm !== null && status.remainingKm <= 0;
  }).length;
  return `<div class="hero stats-hero"><div><p class="eyebrow">LOCAL INSIGHTS</p><h2>Know what your records are saying</h2><p class="muted">Metrics are calculated only from the data you keep on this device.</p></div><div class="card-actions"><button class="secondary compact-button" data-tab="fill-ups">View fuel</button><button class="secondary compact-button" data-tab="expenses">View costs</button></div></div><div class="stats-grid">${statCard("⛽", String(fillUps.length), "Fill-ups logged")}${statCard("▣", String(expenses.length), "Expenses logged")}${statCard("Σ", formatMoney(totalCost(fillUps, expenses)), "Total costs")}${statCard("▦", formatMoney(monthCosts), "This month")}${statCard("◒", consumption ? `${consumption.toFixed(1)} L/100 km` : "—", "Avg consumption")}${statCard("↗", lifetime.distanceKm ? `${lifetime.distanceKm.toLocaleString()} km` : "—", "Lifetime distance")}${statCard("⌁", lifetime.kmPerLiter ? `${lifetime.kmPerLiter.toFixed(1)} km/L` : "—", "Lifetime economy")}${statCard("🔧", String(dueMaintenance), "Services due")}</div><div class="panel insight"><h2>Next best action</h2><p class="muted">${!vehicles.length ? "Add your first car to begin connecting fuel, expenses, and maintenance." : !fillUps.length ? "Log your first fill-up to start measuring distance and fuel economy." : fillUps.length < 2 ? "Add another fill-up with a new odometer reading to unlock lifetime economy." : dueMaintenance ? "A vehicle has reached its maintenance threshold. Review the Cars tab for the next service kilometre." : "Keep recording fill-ups and costs to make your lifetime metrics more useful."}</p><button class="secondary compact-button" data-tab="${!vehicles.length ? "cars" : !fillUps.length || fillUps.length < 2 ? "fill-ups" : dueMaintenance ? "cars" : "expenses"}">${!vehicles.length ? "Add a car" : !fillUps.length || fillUps.length < 2 ? "Add fuel record" : dueMaintenance ? "Review maintenance" : "Add an expense"}</button></div>`;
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

function showVehicleForm(vehicleId?: string): void {
  const existing = vehicles.find((vehicle) => vehicle.id === vehicleId);
  app.querySelector(".modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", `${existing ? "Edit" : "Add"} car`);
  modal.innerHTML = `<form class="form panel"><div class="form-header"><div><p class="eyebrow">${existing ? "EDIT CAR" : "NEW CAR"}</p><h2>${existing ? "Edit car" : "Add a car"}</h2></div><button type="button" class="close" aria-label="Close">×</button></div><label>Name<input name="name" required value="${escapeHtml(existing?.name ?? "")}" placeholder="e.g. Daily driver"></label><label>Type<input name="type" required value="${escapeHtml(existing?.type ?? "")}" placeholder="e.g. Toyota Corolla"></label><label>Year<input name="year" required type="number" min="1886" max="${new Date().getFullYear() + 1}" value="${existing?.year ?? new Date().getFullYear()}"></label><label>Drive type<select name="powertrain">${Object.entries(powertrainLabels).map(([value, label]) => `<option value="${value}" ${existing?.powertrain === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><label>Current odometer (km)<input name="currentOdometerKm" type="number" min="0" step="1" value="${existing ? currentOdometerKm(existing, fillUps) : 0}"></label><fieldset><legend>Latest oil service (optional)</legend><label>Service odometer (km)<input name="latestMaintenanceOdometerKm" type="number" min="0" step="1" value="${existing?.latestMaintenanceOdometerKm ?? ""}"></label><label>Service date<input name="latestMaintenanceDate" type="date" value="${existing?.latestMaintenanceDate ?? ""}"></label><label>Oil type<select name="oilType"><option value="">Not specified</option>${Object.entries(oilTypeLabels).map(([value, label]) => `<option value="${value}" ${existing?.oilType === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><p class="muted">Next service is suggested after 5,000 km from this service.</p></fieldset><label>Notes<textarea name="notes" rows="3" placeholder="Optional notes">${escapeHtml(existing?.notes ?? "")}</textarea></label><label class="toggle"><input name="tcoEnabled" type="checkbox" ${existing?.tcoEnabled ? "checked" : ""}> Include in TCO calculations</label><p class="error" data-error></p><button class="primary" type="submit">Save car</button></form>`;
  document.body.append(modal);
  const close = () => modal.remove();
  modal.querySelector<HTMLButtonElement>(".close")?.addEventListener("click", close);
  modal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  modal.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  modal.querySelector("form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const maintenanceKm = String(form.get("latestMaintenanceOdometerKm") ?? "");
    const oilValue = String(form.get("oilType") ?? "");
    const input: VehicleInput = { name: String(form.get("name") ?? ""), type: String(form.get("type") ?? ""), year: Number(form.get("year")), notes: String(form.get("notes") ?? ""), powertrain: String(form.get("powertrain")) as Powertrain, tcoEnabled: form.get("tcoEnabled") === "on", currentOdometerKm: Number(form.get("currentOdometerKm") ?? 0), latestMaintenanceOdometerKm: maintenanceKm ? Number(maintenanceKm) : null, latestMaintenanceDate: String(form.get("latestMaintenanceDate") ?? "") || null, oilType: oilValue && isOilType(oilValue) ? oilValue : null };
    try {
      const saved = createVehicle(input, existing?.id);
      const nextVehicles = existing ? vehicles.map((item) => item.id === existing.id ? { ...saved, createdAt: existing.createdAt } : item) : [saved, ...vehicles];
      await commitData({ vehicles: syncVehicleOdometers(nextVehicles, fillUps), fillUps, expenses, chargingSessions, maintenanceRecords });
      modal.remove();
      render();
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
  const impact = kind === "fill-ups"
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
  const nextVehicles = kind === "fill-ups" ? syncVehicleOdometers(vehicles, nextFillUps) : vehicles;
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
  showRecordForm("fill-ups", `<label>Car<select name="vehicleId">${vehicleOptions(existing?.vehicleId ?? vehicleId)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (km)<input name="odometerKm" type="number" min="0" step="1" required value="${existing?.odometerKm ?? ""}"></label><label>Liters<input name="liters" type="number" min="0.01" step="0.01" required value="${existing?.liters ?? ""}"></label><label>Total paid<input name="totalAmount" type="number" min="0" step="0.01" required value="${existing?.totalAmount ?? ""}"></label><label class="toggle"><input name="fullTank" type="checkbox" ${existing?.fullTank !== false ? "checked" : ""}> Full tank</label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showExpenseForm(id?: string, vehicleId?: string): void {
  const existing = expenses.find((item) => item.id === id);
  showRecordForm("expenses", `<label>Car<select name="vehicleId">${vehicleOptions(existing?.vehicleId ?? vehicleId)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Category<select name="category">${["Maintenance", "Repair", "Insurance", "Registration", "Parking", "Other"].map((item) => `<option ${existing?.category === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Amount<input name="amount" type="number" min="0" step="0.01" required value="${existing?.amount ?? ""}"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showChargingForm(id?: string, vehicleId?: string): void {
  const existing = chargingSessions.find((item) => item.id === id);
  const compatibleVehicles = vehicles.filter((vehicle) => vehicle.powertrain === "plug-in-hybrid" || vehicle.powertrain === "electric");
  if (!compatibleVehicles.length) return;
  const selectedVehicle = existing?.vehicleId ?? vehicleId;
  const options = compatibleVehicles.map((vehicle) => `<option value="${escapeHtml(vehicle.id)}" ${selectedVehicle === vehicle.id ? "selected" : ""}>${escapeHtml(vehicle.name)}</option>`).join("");
  const defaultVehicle = compatibleVehicles.find((vehicle) => vehicle.id === selectedVehicle) ?? compatibleVehicles[0];
  showRecordForm("charging", `<label>Car<select name="vehicleId" required>${options}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (km)<input name="odometerKm" type="number" min="0" step="1" required value="${existing?.odometerKm ?? currentOdometerKm(defaultVehicle, fillUps)}"></label><label>Energy (kWh)<input name="kWh" type="number" min="0.01" step="0.01" required value="${existing?.kWh ?? ""}"></label><label>Total paid<input name="totalAmount" type="number" min="0" step="0.01" required value="${existing?.totalAmount ?? ""}"></label><label>Charger type<select name="chargerType">${["home", "public", "destination"].map((item) => `<option value="${item}" ${existing?.chargerType === item ? "selected" : ""}>${item[0].toUpperCase()}${item.slice(1)}</option>`).join("")}</select></label><label>Location<input name="location" value="${escapeHtml(existing?.location ?? "")}" placeholder="Optional"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
}

function showMaintenanceForm(id?: string, vehicleId?: string): void {
  const existing = maintenanceRecords.find((item) => item.id === id);
  const selectedVehicle = existing?.vehicleId ?? vehicleId;
  const defaultVehicle = vehicles.find((vehicle) => vehicle.id === selectedVehicle) ?? vehicles[0];
  showRecordForm("maintenance", `<label>Car<select name="vehicleId" required>${vehicleOptions(selectedVehicle)}</select></label><label>Date<input name="date" type="date" required value="${existing?.date ?? new Date().toISOString().slice(0, 10)}"></label><label>Odometer (km)<input name="odometerKm" type="number" min="0" step="1" required value="${existing?.odometerKm ?? currentOdometerKm(defaultVehicle, fillUps)}"></label><label>Category<input name="category" required value="${escapeHtml(existing?.category ?? "")}" placeholder="e.g. Oil change"></label><label>Cost<input name="cost" type="number" min="0" step="0.01" required value="${existing?.cost ?? ""}"></label><label>Provider<input name="provider" value="${escapeHtml(existing?.provider ?? "")}" placeholder="Optional"></label><label>Notes<textarea name="notes" rows="2">${escapeHtml(existing?.notes ?? "")}</textarea></label>`, id);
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
  const close = () => modal.remove();
  modal.querySelector<HTMLButtonElement>(".close")?.addEventListener("click", close);
  modal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  modal.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  modal.querySelector("form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    try {
      if (kind === "fill-ups") {
        const item = createFillUp({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: Number(form.get("odometerKm")), liters: Number(form.get("liters")), totalAmount: Number(form.get("totalAmount")), fullTank: form.get("fullTank") === "on", notes: String(form.get("notes") ?? "") }, recordId);
        const nextFillUps = recordId ? fillUps.map((record) => record.id === recordId ? item : record) : [item, ...fillUps];
        await commitData({ vehicles: syncVehicleOdometers(vehicles, nextFillUps), fillUps: nextFillUps, expenses, chargingSessions, maintenanceRecords });
      } else if (kind === "expenses") {
        const item = createExpense({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), category: String(form.get("category")), amount: Number(form.get("amount")), notes: String(form.get("notes") ?? "") }, recordId);
        const nextExpenses = recordId ? expenses.map((record) => record.id === recordId ? item : record) : [item, ...expenses];
        await commitData({ vehicles, fillUps, expenses: nextExpenses, chargingSessions, maintenanceRecords });
      } else if (kind === "charging") {
        const item = createChargingSession({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: Number(form.get("odometerKm")), kWh: Number(form.get("kWh")), totalAmount: Number(form.get("totalAmount")), chargerType: String(form.get("chargerType")) as ChargingSession["chargerType"], location: String(form.get("location") ?? ""), notes: String(form.get("notes") ?? "") }, recordId);
        const nextChargingSessions = recordId ? chargingSessions.map((record) => record.id === recordId ? item : record) : [item, ...chargingSessions];
        await commitData({ vehicles, fillUps, expenses, chargingSessions: nextChargingSessions, maintenanceRecords });
      } else {
        const item = createMaintenanceRecord({ vehicleId: String(form.get("vehicleId")), date: String(form.get("date")), odometerKm: Number(form.get("odometerKm")), category: String(form.get("category")), cost: Number(form.get("cost")), provider: String(form.get("provider") ?? ""), notes: String(form.get("notes") ?? "") }, recordId);
        const nextMaintenanceRecords = recordId ? maintenanceRecords.map((record) => record.id === recordId ? item : record) : [item, ...maintenanceRecords];
        await commitData({ vehicles, fillUps, expenses, chargingSessions, maintenanceRecords: nextMaintenanceRecords });
      }
      modal.remove(); render();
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
        const nextVehicles = [...importedVehicles, ...vehicles.filter((existing) => !importedVehicles.some((item) => item.id === existing.id))];
        await commitData({ vehicles: nextVehicles, fillUps, expenses, chargingSessions, maintenanceRecords });
      } else {
        const imported = parseBackup(text);
        const nextFillUps = [...imported.fillUps, ...fillUps.filter((existing) => !imported.fillUps.some((item) => item.id === existing.id))];
        const nextExpenses = [...imported.expenses, ...expenses.filter((existing) => !imported.expenses.some((item) => item.id === existing.id))];
        const nextChargingSessions = [...imported.chargingSessions, ...chargingSessions.filter((existing) => !imported.chargingSessions.some((item) => item.id === existing.id))];
        const nextMaintenanceRecords = [...imported.maintenanceRecords, ...maintenanceRecords.filter((existing) => !imported.maintenanceRecords.some((item) => item.id === existing.id))];
        const nextVehicles = syncVehicleOdometers(
          [...imported.vehicles, ...vehicles.filter((existing) => !imported.vehicles.some((item) => item.id === existing.id))],
          nextFillUps,
        );
        await commitData({ vehicles: nextVehicles, fillUps: nextFillUps, expenses: nextExpenses, chargingSessions: nextChargingSessions, maintenanceRecords: nextMaintenanceRecords });
      }
      render();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "The selected file could not be imported.");
    }

  };
  input.click();
}

function chooseRecordImport(kind: "fill-ups" | "expenses"): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".csv,text/csv";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const importedFillUps = kind === "fill-ups" ? fillUpsFromCsv(await file.text()) : [];
      const importedExpenses = kind === "expenses" ? expensesFromCsv(await file.text()) : [];
      const imported = kind === "fill-ups" ? importedFillUps : importedExpenses;
      if (imported.some((item) => !vehicles.some((vehicle) => vehicle.id === item.vehicleId))) throw new Error("CSV contains records for vehicles that are not in this device's local data.");
      const nextFillUps = kind === "fill-ups" ? [...importedFillUps, ...fillUps.filter((item) => !importedFillUps.some((incoming) => incoming.id === item.id))] : fillUps;
      const nextExpenses = kind === "expenses" ? [...importedExpenses, ...expenses.filter((item) => !importedExpenses.some((incoming) => incoming.id === item.id))] : expenses;
      await commitData({ vehicles: syncVehicleOdometers(vehicles, nextFillUps), fillUps: nextFillUps, expenses: nextExpenses, chargingSessions, maintenanceRecords });
      render();
    } catch (error) { window.alert(error instanceof Error ? error.message : "The selected CSV could not be imported."); }
  };
  input.click();
}

function formatMoney(value: number): string { return `₱${value.toFixed(2)}`; }
function formatDate(value: string): string { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`)); }
function tabLabel(tab: Tab): string { return tab.replace("-", " ").replace(/^\w/, (c) => c.toUpperCase()); }
function tabIcon(tab: Tab): string { return ({ "fill-ups": "⛽", expenses: "▣", stats: "◒", cars: "🚙", settings: "⚙" })[tab]; }
function escapeHtml(value: string): string {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

void initialize();
