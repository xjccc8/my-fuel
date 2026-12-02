// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalData } from "../src/backup";
import { createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle } from "../src/core";
import { loadDatabaseSnapshot, saveDatabase } from "../src/storage";
import { registerPwa } from "../src/registerPwa";
// @ts-expect-error Node's runtime includes this builtin; the project does not install Node typings.
import { readFileSync } from "node:fs";

vi.mock("../src/storage", () => ({
  loadDatabaseSnapshot: vi.fn(),
  saveDatabase: vi.fn(),
}));

vi.mock("../src/registerPwa", () => ({
  registerPwa: vi.fn((onStatus: (status: { online: boolean; update: string }) => void) => {
    const controller = { activateUpdate: vi.fn() };
    onStatus({ online: true, update: "available" });
    return controller;
  }),
}));

const car = createVehicle({
  name: "Daily",
  type: "Hatchback",
  year: 2024,
  notes: "",
  powertrain: "combustion",
  tcoEnabled: false,
  currentOdometerKm: 16000,
  latestMaintenanceOdometerKm: 10000,
}, "car");
const electricCar = createVehicle({
  name: "Electric",
  type: "EV",
  year: 2025,
  notes: "",
  powertrain: "electric",
  tcoEnabled: false,
  currentOdometerKm: 12000,
}, "electric-car");
const plugInCar = createVehicle({
  name: "Plug-in",
  type: "PHEV",
  year: 2025,
  notes: "",
  powertrain: "plug-in-hybrid",
  tcoEnabled: false,
  currentOdometerKm: 8000,
}, "plug-in-car");

function data(overrides: Partial<LocalData> = {}): LocalData {
  return {
    vehicles: [car, electricCar, plugInCar],
    fillUps: [],
    expenses: [],
    chargingSessions: [],
    maintenanceRecords: [],
    currency: "PHP",
    ...overrides,
  };
}

function fillUpRecord(
  vehicleId: string,
  id: string,
  date: string,
  odometerKm: number,
  liters: number,
  fullTank: boolean,
  totalAmount = liters,
) {
  return createFillUp({ vehicleId, date, odometerKm, liters, totalAmount, fullTank, notes: "" }, id);
}

async function startApp(initial = data()): Promise<void> {
  vi.resetModules();
  vi.mocked(loadDatabaseSnapshot).mockResolvedValueOnce({ data: initial, revision: 0 });
  let nextRevision = 0;
  vi.mocked(saveDatabase).mockImplementation(async () => ++nextRevision);
  document.body.innerHTML = '<div id="app"></div>';
  await import("../src/main");
  await vi.waitFor(() => expect(document.querySelector("#app .topbar")).not.toBeNull());
}

function click(selector: string, context: ParentNode = document): void {
  const element = context.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  element.click();
}

function setValue(form: HTMLFormElement, name: string, value: string): void {
  const control = form.elements.namedItem(name);
  if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement)) {
    throw new Error(`Missing form control: ${name}`);
  }
  control.value = value;
}

async function submit(form: HTMLFormElement): Promise<void> {
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(document.querySelector(".modal")).toBeNull());
}

describe("charging, maintenance, and fill-up UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("shows vehicle lifetime and latest interval economy with recent fill-ups and a preselected action", async () => {
    const fillUps = [
      fillUpRecord(car.id, "daily-baseline", "2026-01-01", 10000, 31, true),
      fillUpRecord(car.id, "daily-partial", "2026-01-05", 10500, 10, false),
      fillUpRecord(car.id, "daily-close-1", "2026-01-12", 11000, 15, true),
      fillUpRecord(car.id, "daily-close-2", "2026-01-20", 12000, 40, true),
      fillUpRecord(plugInCar.id, "plugin-baseline", "2026-01-02", 5000, 32, true),
      fillUpRecord(plugInCar.id, "plugin-close", "2026-01-15", 6000, 20, true),
    ];
    await startApp(data({ vehicles: [car, plugInCar], fillUps }));

    const overview = document.querySelector<HTMLElement>(".overview-content");
    expect(overview).not.toBeNull();
    expect(overview?.textContent ?? "").toMatch(/lifetime fuel economy/i);
    expect(overview?.querySelector(".economy-value")?.textContent).toBe("3.3 L/100 km");
    expect(overview?.textContent).toContain("2 completed intervals");
    expect(overview?.querySelector(".latest-interval-value")?.textContent).toBe("4.0 L/100 km");
    expect(overview?.querySelector(".interval-comparison")?.textContent ?? "").toContain("37.5%");
    expect(overview?.textContent).toContain("16,000 km");
    expect(overview?.querySelector(".recent-fill-ups")?.textContent).toContain("15.0 L");
    expect(overview?.querySelectorAll(".recent-fill-ups li")).toHaveLength(3);
    expect(overview?.querySelector(".recent-fill-ups")?.textContent).not.toContain("20.0 L");
    expect(overview?.querySelector(".overview-trend")).not.toBeNull();
    expect(overview?.querySelector(".overview-trend figcaption")?.textContent).toContain("completed intervals");
    expect(overview?.querySelector(".overview-support [data-tab=costs]")).not.toBeNull();
    expect(overview?.querySelector(".overview-support [data-tab=garage]")).not.toBeNull();
    expect(overview?.querySelectorAll(".overview-support .primary")).toHaveLength(0);
    expect(overview?.querySelectorAll(".primary")).toHaveLength(1);

    click('[data-action="add-fill-up"]');
    expect(document.querySelector<HTMLSelectElement>(".modal select[name=vehicleId]")?.value).toBe(car.id);
  });

  it("switches Overview metrics and recent fill-ups without mixing vehicle data", async () => {
    const fillUps = [
      fillUpRecord(car.id, "daily-base-switch", "2026-01-01", 10000, 30, true),
      fillUpRecord(car.id, "daily-close-switch", "2026-01-10", 11000, 20, true),
      fillUpRecord(plugInCar.id, "plugin-base-switch", "2026-01-02", 5000, 30, true),
      fillUpRecord(plugInCar.id, "plugin-close-switch", "2026-01-12", 6000, 40, true),
    ];
    await startApp(data({ vehicles: [car, plugInCar], fillUps }));

    const switcher = document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]');
    if (switcher) {
      switcher.value = plugInCar.id;
      switcher.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const overview = document.querySelector<HTMLElement>(".overview-content");
    expect(overview).not.toBeNull();
    expect(overview?.querySelector(".economy-value")?.textContent).toBe("4.0 L/100 km");
    expect(overview?.textContent).toContain("1 completed interval");
    expect(overview?.textContent).toContain("8,000 km");
    expect(overview?.querySelector(".recent-fill-ups")?.textContent).toContain("40.0 L");
    expect(overview?.querySelector(".recent-fill-ups")?.textContent).not.toContain("20.0 L");
    expect(overview?.querySelector(".interval-comparison")).toBeNull();
    expect(overview?.querySelector(".overview-trend")).toBeNull();

    click('[data-action="add-fill-up"]');
    expect(document.querySelector<HTMLSelectElement>(".modal select[name=vehicleId]")?.value).toBe(plugInCar.id);
  });

  it("offers one clear add-car action on an empty Overview", async () => {
    await startApp(data({ vehicles: [] }));

    const emptyState = document.querySelector<HTMLElement>(".overview-empty");
    expect(emptyState).not.toBeNull();
    expect(emptyState?.textContent ?? "").toContain("Start with your first car");
    expect(document.querySelectorAll('[data-action="add-car"]')).toHaveLength(1);
    expect(document.querySelector(".overview-empty .economy-value")).toBeNull();
  });

  it("does not invent economy for baseline-only or incomplete intervals", async () => {
    const baseline = fillUpRecord(car.id, "incomplete-baseline", "2026-01-01", 10000, 30, true);
    const partial = fillUpRecord(car.id, "incomplete-partial", "2026-01-10", 10500, 12, false);

    await startApp(data({ vehicles: [car], fillUps: [baseline] }));
    expect(document.querySelector(".economy-value")?.textContent).toBe("—");
    expect(document.querySelector(".overview-content")?.textContent ?? "").toContain("full-tank fill-up at a higher odometer");
    expect(document.querySelector(".overview-trend")).toBeNull();

    await startApp(data({ vehicles: [car], fillUps: [baseline, partial] }));
    expect(document.querySelector(".economy-value")?.textContent).toBe("—");
    expect(document.querySelector(".overview-content")?.textContent ?? "").toContain("Complete the current interval");
    expect(document.querySelector(".overview-trend")).toBeNull();
  });

  it("shows economy on the closing full-tank record and explains partial-fill status", async () => {
    const baseline = fillUpRecord(car.id, "fuel-baseline", "2026-01-01", 10000, 30, true);
    const partial = fillUpRecord(car.id, "fuel-partial", "2026-01-05", 10500, 20, false);
    const closing = fillUpRecord(car.id, "fuel-close", "2026-01-12", 11000, 20, true);
    const incomplete = fillUpRecord(car.id, "fuel-incomplete", "2026-01-20", 11500, 12, false);
    await startApp(data({ vehicles: [car], fillUps: [baseline, partial, closing, incomplete] }));
    click('[data-tab="fuel"]');

    const baselineRow = document.querySelector<HTMLElement>('[data-fill-up-id="fuel-baseline"]');
    const partialRow = document.querySelector<HTMLElement>('[data-fill-up-id="fuel-partial"]');
    const closingRow = document.querySelector<HTMLElement>('[data-fill-up-id="fuel-close"]');
    const incompleteRow = document.querySelector<HTMLElement>('[data-fill-up-id="fuel-incomplete"]');
    expect(closingRow?.querySelector(".interval-result")?.textContent).toContain("4.0 L/100 km");
    expect(partialRow?.querySelector(".interval-result")).toBeNull();
    expect(partialRow?.querySelector(".interval-status")?.textContent).toContain("Included in interval ending");
    expect(baselineRow?.querySelector(".interval-result")).toBeNull();
    expect(baselineRow?.querySelector(".interval-status")?.textContent).toContain("Baseline full-tank reading");
    expect(incompleteRow?.querySelector(".interval-result")).toBeNull();
    expect(incompleteRow?.querySelector(".interval-status")?.textContent).toContain("Still accumulating");
  });

  it("explains when a tied partial and full-tank reading makes interval order ambiguous", async () => {
    const baseline = fillUpRecord(car.id, "tied-baseline", "2026-01-01", 10000, 30, true);
    const partial = fillUpRecord(car.id, "tied-partial", "2026-01-10", 10500, 12, false);
    const closing = fillUpRecord(car.id, "tied-close", "2026-01-10", 10500, 20, true);
    await startApp(data({ vehicles: [car], fillUps: [baseline, partial, closing] }));
    click('[data-tab="fuel"]');

    const closingRow = document.querySelector<HTMLElement>('[data-fill-up-id="tied-close"]');
    expect(closingRow?.querySelector(".interval-result")).toBeNull();
    expect(closingRow?.querySelector(".interval-status")?.textContent).toContain("check that fill-ups are ordered");
  });

  it("refreshes interval and lifetime economy after saving a closing fill-up", async () => {
    const saved = vi.mocked(saveDatabase);
    const baseline = fillUpRecord(car.id, "saved-baseline", "2026-01-01", 10000, 30, true);
    const firstClosure = fillUpRecord(car.id, "saved-first-close", "2026-01-10", 11000, 15, true);
    await startApp(data({ vehicles: [car], fillUps: [baseline, firstClosure] }));
    click('[data-tab="fuel"]');
    click('[data-action="add-fill-up"]');

    const form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", car.id);
    setValue(form, "date", "2026-01-20");
    setValue(form, "odometerKm", "12000");
    setValue(form, "liters", "20");
    setValue(form, "totalAmount", "20");
    await submit(form);

    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0][0].fillUps).toHaveLength(3);
    expect(document.querySelectorAll(".interval-result")).toHaveLength(2);
    expect(document.querySelector(".interval-result")?.textContent).toContain("2.0 L/100 km");
    click('[data-tab="overview"]');
    expect(document.querySelector(".economy-value")?.textContent).toBe("1.8 L/100 km");
  });

  it("shows fill-ups without charging actions for non-compatible cars and offers charging for plug-ins", async () => {
    await startApp(data({ vehicles: [car, electricCar, plugInCar] }));
    click('[data-tab="fuel"]');

    expect(document.querySelector('[data-action="add-fill-up"]')).not.toBeNull();
    expect(document.querySelector('[data-fuel-view="charging"]')).not.toBeNull();
    expect(document.querySelector('[data-action="add-charging"]')).toBeNull();
    click('[data-fuel-view="charging"]');
    expect(document.querySelector('[data-action="add-charging"]')).not.toBeNull();
    click('[data-action="add-charging"]');
    expect(document.querySelector(".modal")?.textContent).toContain("Add charging session");
    expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-modal")).toBe("true");
    expect([...document.querySelectorAll<HTMLSelectElement>(".modal select[name=vehicleId] option")].map((option) => option.textContent)).toEqual(["Electric", "Plug-in"]);
    document.querySelector(".modal")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".modal")).toBeNull();
  });

  it("adds, edits, and confirms deletion of a charging session through the shared persistence path", async () => {
    const saved = vi.mocked(saveDatabase);
    const maintainedPlugIn = createVehicle({
      name: "Plug-in",
      type: "PHEV",
      year: 2025,
      notes: "",
      powertrain: "plug-in-hybrid",
      tcoEnabled: false,
      currentOdometerKm: 8000,
      latestMaintenanceOdometerKm: 5000,
      maintenanceIntervalKm: 5000,
    }, "maintained-plug-in");
    await startApp(data({ vehicles: [maintainedPlugIn] }));
    click('[data-tab="fuel"]');
    click('[data-fuel-view="charging"]');
    click('[data-action="add-charging"]');

    let form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", maintainedPlugIn.id);
    setValue(form, "date", "2026-11-20");
    setValue(form, "odometerKm", "9000");
    setValue(form, "kWh", "18.5");
    setValue(form, "totalAmount", "4.25");
    setValue(form, "chargerType", "home");
    setValue(form, "location", "Garage");
    await submit(form);

    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0][1]).toBe(0);
    expect(saved.mock.calls[0][0].chargingSessions).toHaveLength(1);
    expect(saved.mock.calls[0][0].vehicles[0].currentOdometerKm).toBe(9000);
    click('[data-tab="garage"]');
    expect(document.body.textContent).toContain("1,000 km remaining");
    click('[data-tab="fuel"]');
    expect(document.body.textContent).toContain("18.5 kWh");

    click("[data-edit-charging]");
    form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "kWh", "20");
    setValue(form, "odometerKm", "10000");
    await submit(form);
    expect(saved).toHaveBeenCalledTimes(2);
    expect(saved.mock.calls[1][0].chargingSessions[0].kWh).toBe(20);
    expect(saved.mock.calls[1][0].vehicles[0].currentOdometerKm).toBe(10000);
    expect(saved.mock.calls[1][1]).toBe(1);
    click('[data-tab="garage"]');
    expect(document.body.textContent).toContain("Maintenance due");

    click('[data-tab="fuel"]');
    click("[data-delete-charging]");
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("charging session"));
    expect(saved.mock.calls[2][0].chargingSessions).toEqual([]);
    expect(saved.mock.calls[2][0].vehicles[0].currentOdometerKm).toBe(10000);
    expect(saved.mock.calls[2][1]).toBe(2);
  });

  it("adds, edits, and deletes fill-ups from the fuel tab", async () => {
    const saved = vi.mocked(saveDatabase);
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="fuel"]');
    click('[data-action="add-fill-up"]');

    let form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", car.id);
    setValue(form, "date", "2026-11-20");
    setValue(form, "odometerKm", "16000");
    setValue(form, "liters", "22");
    setValue(form, "totalAmount", "35");
    await submit(form);

    expect(saved.mock.calls[0][0].fillUps).toHaveLength(1);
    click("[data-edit-fill-up]");
    form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "liters", "23");
    await submit(form);
    expect(saved.mock.calls[1][0].fillUps[0].liters).toBe(23);

    click("[data-delete-fill-up]");
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("fuel economy"));
    expect(saved.mock.calls[2][0].fillUps).toEqual([]);
  });

  it("does not offer charging for a combustion-only garage", async () => {
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="fuel"]');

    expect(document.querySelector('[data-action="add-charging"]')).toBeNull();
    expect(document.querySelector('[data-fuel-view="charging"]')).toBeNull();
    expect(document.body.textContent).toContain("Charging is available for plug-in hybrid and electric vehicles");
  });

  it("adds and edits maintenance and updates the vehicle's due-service summary", async () => {
    const saved = vi.mocked(saveDatabase);
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="garage"]');
    expect(document.body.textContent).toContain("Maintenance due");
    click('[data-action="add-maintenance"]');

    let form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", car.id);
    setValue(form, "date", "2026-11-20");
    setValue(form, "odometerKm", "16000");
    setValue(form, "category", "Oil change");
    setValue(form, "cost", "75");
    setValue(form, "provider", "Local shop");
    await submit(form);

    expect(saved.mock.calls[0][0].maintenanceRecords).toHaveLength(1);
    expect(saved.mock.calls[0][0].vehicles[0].latestMaintenanceOdometerKm).toBe(10000);
    expect(document.body.textContent).toContain("5,000 km remaining");
    click('[data-tab="insights"]');
    const dueCard = [...document.querySelectorAll(".stat-card")].find((item) => item.textContent?.includes("Services due"));
    expect(dueCard?.querySelector("strong")?.textContent).toBe("0");

    click('[data-tab="garage"]');
    click("[data-edit-maintenance]");
    form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "cost", "80");
    await submit(form);
    expect(saved.mock.calls[1][0].maintenanceRecords[0].cost).toBe(80);

    click("[data-delete-maintenance]");
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("maintenance"));
    expect(saved.mock.calls[2][0].maintenanceRecords).toEqual([]);
  });

  it("filters filled lists by vehicle and month and expenses by category", async () => {
    const expenseA = createExpense({ vehicleId: car.id, date: "2026-10-10", category: "Repair", amount: 25, notes: "" }, "expense-a");
    const expenseB = createExpense({ vehicleId: plugInCar.id, date: "2026-11-10", category: "Insurance", amount: 30, notes: "" }, "expense-b");
    const fillUpA = createFillUp({ vehicleId: car.id, date: "2026-10-10", odometerKm: 15000, liters: 12, totalAmount: 25, fullTank: true, notes: "" }, "fill-a");
    const fillUpB = createFillUp({ vehicleId: plugInCar.id, date: "2026-11-10", odometerKm: 8000, liters: 15, totalAmount: 30, fullTank: true, notes: "" }, "fill-b");
    const chargeA = createChargingSession({ vehicleId: plugInCar.id, date: "2026-10-10", odometerKm: 7000, kWh: 10, totalAmount: 2, chargerType: "home", location: "", notes: "" }, "charge-a");
    const chargeB = createChargingSession({ vehicleId: plugInCar.id, date: "2026-11-10", odometerKm: 8000, kWh: 15, totalAmount: 3, chargerType: "public", location: "", notes: "" }, "charge-b");
    const maintenance = createMaintenanceRecord({ vehicleId: car.id, date: "2026-11-12", odometerKm: 16000, category: "Oil change", cost: 50, provider: "", notes: "" }, "maintenance-a");
    await startApp(data({ fillUps: [fillUpA, fillUpB], expenses: [expenseA, expenseB], chargingSessions: [chargeA, chargeB], maintenanceRecords: [maintenance] }));

    click('[data-tab="fuel"]');
    const fillUpVehicle = document.querySelector<HTMLSelectElement>('[data-filter="fillUpsVehicle"]')!;
    fillUpVehicle.value = car.id;
    fillUpVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const fillUpMonth = document.querySelector<HTMLSelectElement>('[data-filter="fillUpsMonth"]')!;
    fillUpMonth.value = "2026-10";
    fillUpMonth.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.body.textContent).toContain("12.0 L");
    expect(document.body.textContent).not.toContain("15.0 L");

    click('[data-tab="fuel"]');
    click('[data-fuel-view="charging"]');
    const chargingVehicle = document.querySelector<HTMLSelectElement>('[data-filter="chargingVehicle"]')!;
    chargingVehicle.value = plugInCar.id;
    chargingVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const chargeMonth = document.querySelector<HTMLSelectElement>('[data-filter="chargingMonth"]')!;
    chargeMonth.value = "2026-10";
    chargeMonth.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.body.textContent).toContain("10.0 kWh");
    expect(document.body.textContent).not.toContain("15.0 kWh");

    click('[data-tab="insights"]');
    click('[data-tab="costs"]');
    const category = document.querySelector<HTMLSelectElement>('[data-filter="expensesCategory"]')!;
    category.value = "Repair";
    category.dispatchEvent(new Event("change", { bubbles: true }));
    const expenseVehicle = document.querySelector<HTMLSelectElement>('[data-filter="expensesVehicle"]')!;
    expenseVehicle.value = car.id;
    expenseVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const expenseMonth = document.querySelector<HTMLSelectElement>('[data-filter="expensesMonth"]')!;
    expenseMonth.value = "2026-10";
    expenseMonth.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.querySelectorAll(".record h3")).toHaveLength(1);
    expect(document.querySelector(".record h3")?.textContent).toContain("Repair");
    expect(document.body.textContent).toContain("maintenance log");

    click('[data-tab="garage"]');
    const maintenanceVehicle = document.querySelector<HTMLSelectElement>('[data-filter="maintenanceVehicle"]')!;
    maintenanceVehicle.value = car.id;
    maintenanceVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const maintenanceMonth = document.querySelector<HTMLSelectElement>('[data-filter="maintenanceMonth"]')!;
    maintenanceMonth.value = "2026-11";
    maintenanceMonth.dispatchEvent(new Event("change", { bubbles: true }));
    const maintenanceCategory = document.querySelector<HTMLSelectElement>('[data-filter="maintenanceCategory"]')!;
    maintenanceCategory.value = "Oil change";
    maintenanceCategory.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.body.textContent).toContain("Oil change");
  });

  it("offers an add-car state instead of record forms when no vehicles exist", async () => {
    await startApp(data({ vehicles: [] }));
    click('[data-tab="fuel"]');

    expect(document.body.textContent).toContain("Connect a car first");
    expect(document.querySelector('[data-action="add-charging"]')).toBeNull();
    expect(document.querySelector('[data-action="add-fill-up"]')).toBeNull();
    click('[data-tab="insights"]');
    click('[data-tab="costs"]');
    expect(document.body.textContent).toContain("Connect a car first");
    expect(document.querySelector('[data-action="add-expense"]')).toBeNull();
    click('[data-tab="garage"]');
    expect(document.body.textContent).toContain("Start with your first car");
  });

  it("keeps maintenance costs separate from expense totals while linking to the maintenance log", async () => {
    const maintenance = createMaintenanceRecord({ vehicleId: car.id, date: "2026-11-12", odometerKm: 16000, category: "Oil change", cost: 50, provider: "", notes: "" }, "maintenance-cost");
    const expense = createExpense({ vehicleId: car.id, date: "2026-11-12", category: "Maintenance", amount: 50, notes: "" }, "expense-cost");
    await startApp(data({ vehicles: [car], maintenanceRecords: [maintenance], expenses: [expense] }));
    click('[data-tab="costs"]');

    expect(document.body.textContent).toContain("Expense categories");
    expect(document.body.textContent).toContain("Maintenance is tracked separately");
    expect(document.querySelector('[data-tab="garage"]')).not.toBeNull();
    click('[data-tab="insights"]');
    expect(document.body.textContent).toContain("₱50.00");
    expect(document.body.textContent).not.toContain("₱100.00");
  });

  it("renders analytics sections and data-sufficiency guidance", async () => {
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="insights"]');
    expect(document.body.textContent).toContain("Monthly cost trend");
    expect(document.body.textContent).toContain("Spend by category");
    expect(document.body.textContent).toContain("Vehicle comparison");
    expect(document.body.textContent).toContain("Total cost of ownership");
    expect(document.body.textContent).toContain("Not enough data");
  });

  it("keeps monthly costs, categories, distance, comparisons, and TCO visible in Insights", async () => {
    const tcoCar = createVehicle({
      name: "TCO Daily",
      type: "Sedan",
      year: 2024,
      notes: "",
      powertrain: "combustion",
      tcoEnabled: true,
      currentOdometerKm: 11000,
    }, "tco-daily");
    const fillUps = [
      fillUpRecord(tcoCar.id, "insight-baseline", "2026-10-01", 10000, 30, true),
      fillUpRecord(tcoCar.id, "insight-close", "2026-11-10", 11000, 20, true),
    ];
    const expense = createExpense({ vehicleId: tcoCar.id, date: "2026-11-11", category: "Parking", amount: 20, notes: "" }, "insight-parking");
    await startApp(data({ vehicles: [tcoCar], fillUps, expenses: [expense] }));
    click('[data-tab="insights"]');

    const statCards = [...document.querySelectorAll<HTMLElement>(".stats-grid .stat-card")];
    expect(statCards.find((card) => card.textContent?.includes("Total costs"))?.textContent).toContain("₱70.00");
    expect(statCards.find((card) => card.textContent?.includes("Cost per distance"))?.textContent).toContain("₱0.07");
    expect(document.querySelector(".analytics-section")?.textContent).toContain("2026-11");
    expect(document.querySelector(".category-grid")?.textContent).toContain("Fuel");
    expect(document.querySelector(".category-grid")?.textContent).toContain("Parking");
    expect(document.querySelector(".comparison-card")).not.toBeNull();
    expect([...document.querySelectorAll<HTMLElement>(".analytics-section")][2]?.textContent).toContain("TCO Daily");
    expect(document.body.textContent).toContain("₱0.07 per km across vehicles included in TCO");
  });

  it("shows a currency warning instead of successful zero totals when currency data is invalid", async () => {
    const expense = createExpense({ vehicleId: car.id, date: "2026-11-20", category: "Parking", amount: 125.5, notes: "" }, "mixed-currency-expense");
    await startApp(data({ vehicles: [car], expenses: [expense], currency: "ZZZ" }));
    click('[data-tab="insights"]');

    const totalCosts = [...document.querySelectorAll<HTMLElement>(".stats-grid .stat-card")]
      .find((card) => card.textContent?.includes("Total costs"));
    expect(document.querySelector('[aria-label="Data sufficiency"]')?.textContent).toMatch(/database currency.*unavailable or invalid/i);
    expect(totalCosts?.textContent).toContain("—");
    expect(totalCosts?.textContent).not.toMatch(/0\.00/);
  });

  it("creates, edits, filters, and deletes expenses from the Insights Costs section", async () => {
    const saved = vi.mocked(saveDatabase);
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="insights"]');
    click('[data-tab="costs"]');
    click('[data-action="add-expense"]');

    let form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", car.id);
    setValue(form, "date", "2026-11-20");
    setValue(form, "category", "Parking");
    setValue(form, "amount", "25");
    await submit(form);

    expect(saved.mock.calls[0][0].expenses).toHaveLength(1);
    expect(document.querySelector(".record h3")?.textContent).toContain("Parking");
    const record = document.querySelector<HTMLElement>(".record")!;
    click("[data-edit-expense]", record);
    form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "amount", "30");
    await submit(form);
    expect(saved.mock.calls[1][0].expenses[0].amount).toBe(30);

    click("[data-delete-expense]", document.querySelector(".record")!);
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(saved.mock.calls[2][0].expenses).toEqual([]);
  });

  it("opens the selected vehicle Overview from Garage and Insights comparisons", async () => {
    await startApp(data({ vehicles: [car, plugInCar] }));
    click('[data-tab="garage"]');

    const garageOverview = document.querySelector<HTMLButtonElement>(
      `[data-action="view-vehicle-overview"][data-vehicle-id="${plugInCar.id}"]`,
    );
    expect(garageOverview).not.toBeNull();
    garageOverview?.click();
    expect(document.querySelector(".overview-content h2")?.textContent).toBe(plugInCar.name);
    expect(document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.value).toBe(plugInCar.id);

    click('[data-tab="insights"]');
    const comparisonOverview = document.querySelector<HTMLButtonElement>(
      `[data-action="view-vehicle-overview"][data-vehicle-id="${car.id}"]`,
    );
    expect(comparisonOverview).not.toBeNull();
    comparisonOverview?.click();
    expect(document.querySelector(".overview-content h2")?.textContent).toBe(car.name);
    expect(document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.value).toBe(car.id);
  });

  it("keeps backup, restore, CSV, reset, and confirmed deletion actions in Settings", async () => {
    await startApp(data({ vehicles: [car] }));
    click('[data-action="open-settings"]');

    expect(document.querySelector('[data-action="backup"]')).not.toBeNull();
    expect(document.querySelector('[data-action="import"][data-format="json"]')).not.toBeNull();
    expect(document.querySelector('[data-action="export"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-action="import-records"]').length).toBeGreaterThan(0);
    expect(document.querySelector('[data-action="reset-preferences"]')).not.toBeNull();
    expect(document.querySelector('[data-action="clear-data"]')?.textContent).toContain("Delete all local data");
    click('[data-action="clear-data"]');
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Delete every vehicle and record"));
  });

  it("persists unit and appearance settings and resets them without relabeling amounts", async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    await startApp(data({ vehicles: [car], currency: "CAD" }));
    const saved = vi.mocked(saveDatabase);
    click('[data-action="open-settings"]');
    const distance = document.querySelector<HTMLSelectElement>('[data-preference="distanceUnit"]')!;
    distance.value = "mi";
    distance.dispatchEvent(new Event("change", { bubbles: true }));
    const theme = document.querySelector<HTMLSelectElement>('[data-preference="theme"]')!;
    theme.value = "light";
    theme.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(stored.get("my-fuel:preferences:v1")).toContain('"distanceUnit":"mi"');
    click('[data-action="reset-preferences"]');
    expect(stored.has("my-fuel:preferences:v1")).toBe(false);
    expect(document.querySelector<HTMLSelectElement>('[data-preference="distanceUnit"]')?.value).toBe("km");
    expect(document.querySelector<HTMLInputElement>('[data-preference="currency"]')?.value).toBe("CAD");
    expect(saved).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("requires confirmation before changing currency and keeps historical amount values unchanged", async () => {
    const saved = vi.mocked(saveDatabase);
    const expense = createExpense({ vehicleId: car.id, date: "2026-11-20", category: "Parking", amount: 125.5, notes: "" }, "currency-expense");
    await startApp(data({ vehicles: [car], expenses: [expense], currency: "PHP" }));
    click('[data-action="open-settings"]');
    const currency = document.querySelector<HTMLInputElement>('[data-preference="currency"]')!;
    const confirm = vi.mocked(window.confirm);
    confirm.mockReturnValueOnce(false);
    currency.value = "USD";
    currency.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());

    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/historical amounts.*not be converted/i));
    expect(saved).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLInputElement>('[data-preference="currency"]')?.value).toBe("PHP");

    confirm.mockReturnValueOnce(true);
    const acceptedCurrency = document.querySelector<HTMLInputElement>('[data-preference="currency"]')!;
    acceptedCurrency.value = "USD";
    acceptedCurrency.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(saved.mock.calls[0][0].currency).toBe("USD");
    expect(saved.mock.calls[0][0].expenses[0].amount).toBe(125.5);
  });

  it("keeps every navigation tab and action control accessibly named", async () => {
    await startApp(data({ vehicles: [car, plugInCar] }));

    const navigation = document.querySelector<HTMLElement>(".primary-nav");
    expect(navigation?.getAttribute("aria-label")).toBe("Primary navigation");
    const destinations = [...navigation!.querySelectorAll<HTMLButtonElement>("button")];
    expect(destinations.map((button) => button.textContent?.trim())).toEqual(["Overview", "Fuel", "Garage", "Insights"]);
    expect(destinations.filter((button) => button.getAttribute("aria-current") === "page").map((button) => button.textContent?.trim())).toEqual(["Overview"]);
    expect(document.querySelector('[data-action="open-settings"]')?.getAttribute("aria-label")).toBe("Open profile and settings");
    expect(document.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull();
    const fuelButton = document.querySelector<HTMLButtonElement>('[data-tab="fuel"]')!;
    fuelButton.focus();
    fuelButton.click();
    expect([...document.querySelectorAll(".primary-nav [aria-current=page]")].map((button) => button.textContent?.trim())).toEqual(["Fuel"]);
    const fuelSubviewButtons = [...document.querySelectorAll<HTMLButtonElement>(".fuel-subnav-button")];
    expect(fuelSubviewButtons.map((button) => button.textContent?.trim())).toEqual(["Fill-ups", "Charging"]);
    expect(fuelSubviewButtons.find((button) => button.getAttribute("aria-pressed") === "true")?.textContent?.trim()).toBe("Fill-ups");
    fuelSubviewButtons[1].click();
    expect(document.querySelector('[data-fuel-view="charging"]')?.getAttribute("aria-pressed")).toBe("true");
    const settingsButton = document.querySelector<HTMLButtonElement>('[data-action="open-settings"]')!;
    settingsButton.focus();
    settingsButton.click();
    expect(document.body.textContent).toContain("Appearance & units");
    expect(document.activeElement).toBe(document.querySelector("#app h1"));

    const actions = document.querySelectorAll<HTMLButtonElement>(
      "[data-action], [data-delete-id], [data-edit-vehicle], [data-delete-fill-up], [data-edit-fill-up], " +
      "[data-delete-expense], [data-edit-expense], [data-delete-charging], [data-edit-charging], " +
      "[data-delete-maintenance], [data-edit-maintenance]",
    );
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action.getAttribute("aria-label")?.trim() || action.textContent?.trim()).toBeTruthy();
    }
  });

  it("preserves the selected car across routes and falls back after deleting it", async () => {
    await startApp(data({ vehicles: [car, plugInCar] }));

    const switcher = document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')!;
    expect(switcher.value).toBe(car.id);
    switcher.value = plugInCar.id;
    switcher.focus();
    switcher.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.value).toBe(plugInCar.id);
    expect(document.activeElement).toBe(document.querySelector('[data-control="vehicle-switcher"]'));

    click('[data-tab="fuel"]');
    expect(document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.value).toBe(plugInCar.id);
    click('[data-tab="garage"]');
    click(`[data-delete-id="${plugInCar.id}"]`);
    await vi.waitFor(() => expect(document.querySelector<HTMLSelectElement>('[data-control="vehicle-switcher"]')?.value).toBe(car.id));
  });

  it("keeps the available PWA update action reachable from the shared shell", async () => {
    vi.stubEnv("PROD", true);
    await startApp(data({ vehicles: [car] }));

    expect(document.querySelector('[role="status"]')?.textContent).toContain("App update ready");
    expect(document.querySelector('[data-action="apply-update"]')).not.toBeNull();
    click('[data-action="apply-update"]');
    expect(vi.mocked(registerPwa)).toHaveBeenCalledOnce();
    expect(vi.mocked(registerPwa).mock.results[0].value.activateUpdate).toHaveBeenCalledOnce();
  });

  it("traps keyboard focus in dialogs and restores it to the opener when closed", async () => {
    await startApp(data({ vehicles: [] }));

    const opener = document.querySelector<HTMLButtonElement>('[data-action="add-car"]')!;
    opener.focus();
    opener.click();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-label")).toBe("Add car");

    const first = dialog.querySelector<HTMLButtonElement>(".close")!;
    const last = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(document.activeElement).toBe(first);

    last.focus();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);

    first.focus();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(last);

    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("moves focus to the updated page heading after a dialog submission", async () => {
    await startApp(data({ vehicles: [] }));

    const opener = document.querySelector<HTMLButtonElement>('[data-action="add-car"]')!;
    opener.focus();
    opener.click();
    const form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "name", "New car");
    setValue(form, "type", "Compact");
    await submit(form);

    expect(document.activeElement).toBe(document.querySelector("h1"));
  });

  it("follows system theme changes and preserves responsive accessibility affordances", async () => {
    const listeners: Array<(event: Event) => void> = [];
    let prefersLight = false;
    vi.stubGlobal("matchMedia", () => ({
      matches: prefersLight,
      media: "(prefers-color-scheme: light)",
      addEventListener: (_type: string, listener: EventListener) => { listeners.push(listener); },
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList);
    await startApp(data({ vehicles: [car] }));
    expect(document.documentElement.dataset.theme).toBe("dark");

    prefersLight = true;
    listeners.forEach((listener) => listener(new Event("change")));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("keeps responsive controls and text colors accessible in both themes", () => {
    const styles = readFileSync("src/styles.css", "utf8");
    expect(styles).toMatch(/button\s*\{[^}]*min-width:\s*44px/s);
    expect(styles).toMatch(/button\s*\{[^}]*min-height:\s*44px/s);
    expect(styles).toMatch(/\.form input,\s*\.form select,\s*\.form textarea\s*\{[^}]*min-height:\s*44px/s);
    expect(styles).toMatch(/\.form label\s*\{[^}]*height:\s*auto/s);
    expect(styles).toMatch(/\.form label\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    expect(styles).toMatch(/\.settings-panel label\s*\{[^}]*height:\s*auto[^}]*overflow-wrap:\s*anywhere/s);
    expect(styles).toMatch(/\.filter-label\s*\{[^}]*height:\s*auto[^}]*overflow-wrap:\s*anywhere/s);
    expect(styles).toMatch(/\.delete\s*\{[^}]*min-width:\s*44px/s);
    expect(styles).toMatch(/\.primary-nav button\s*\{[^}]*min-width:\s*0[^}]*overflow-wrap:\s*anywhere/s);
    expect(styles).toMatch(/\.primary-nav button\s*\{[^}]*white-space:\s*normal/s);
    expect(styles).toMatch(/\.fuel-subnav-button\s*\{[^}]*min-height:\s*46px/s);
    expect(styles).toMatch(/\.comparison-card\s*\{[^}]*min-width:\s*0[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/s);
    expect(styles).toContain(':root[data-theme="light"]');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    const stackingOrder = (selector: string): number => {
      const rule = styles.match(new RegExp(`${selector.replace(".", "\\.")}\\s*\\{[^}]*z-index:\\s*(\\d+)`, "s"));
      return Number(rule?.[1] ?? 0);
    };
    expect(stackingOrder(".modal")).toBeGreaterThan(stackingOrder(".primary-nav"));
    expect(styles).toContain("env(safe-area-inset-bottom");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toMatch(/min-width:\s*320px/);
    expect(styles).toMatch(/@media\s*\(min-width:\s*700px\)/);
    expect(styles).toContain("overflow-wrap: anywhere");
    expect(styles).toMatch(/\.form label\s*\{[^}]*color:\s*var\(--muted\)/s);
    expect(styles).toMatch(/\.error\s*\{[^}]*color:\s*var\(--danger\)/s);
    expect(styles).toMatch(/\.delete\s*\{[^}]*color:\s*var\(--danger\)/s);

    const color = (selector: string, property: string): string => {
      const start = styles.indexOf(selector);
      const open = styles.indexOf("{", start);
      const end = styles.indexOf("}", open);
      const declaration = styles.slice(open + 1, end);
      const value = declaration.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`))?.[1].trim();
      if (!value) throw new Error(`Missing ${property} in ${selector}`);
      return value;
    };
    const contrastRatio = (foreground: string, background: string): number => {
      const luminance = (hex: string): number => {
        const normalized = hex.slice(1).length === 3 ? [...hex.slice(1)].map((value) => value + value).join("") : hex.slice(1);
        const channels = normalized.match(/.{2}/g)!.map((channel) => parseInt(channel, 16) / 255).map((value) =>
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    for (const selector of [":root", ':root[data-theme="light"]']) {
      expect(contrastRatio(color(selector, "--muted"), color(selector, "--surface"))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(color(selector, "--olive-bright"), color(selector, "--surface"))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(color(selector, "--danger"), color(selector, "--surface"))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
