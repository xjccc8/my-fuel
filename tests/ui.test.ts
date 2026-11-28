// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalData } from "../src/backup";
import { createChargingSession, createExpense, createFillUp, createMaintenanceRecord, createVehicle } from "../src/core";
import { loadDatabase, saveDatabase } from "../src/storage";

vi.mock("../src/storage", () => ({
  loadDatabase: vi.fn(),
  saveDatabase: vi.fn(),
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

async function startApp(initial = data()): Promise<void> {
  vi.resetModules();
  vi.mocked(loadDatabase).mockResolvedValueOnce(initial);
  vi.mocked(saveDatabase).mockResolvedValue(undefined);
  document.body.innerHTML = '<div id="app"></div>';
  await import("../src/main");
  await vi.waitFor(() => expect(document.querySelector("#app")?.textContent).toContain("Your cars"));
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
  });

  it("shows fill-ups without charging actions for non-compatible cars and offers charging for plug-ins", async () => {
    await startApp(data({ vehicles: [car, electricCar, plugInCar] }));
    click('[data-tab="fill-ups"]');

    expect(document.querySelector('[data-action="add-fill-up"]')).not.toBeNull();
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
    await startApp(data({ vehicles: [plugInCar] }));
    click('[data-tab="fill-ups"]');
    click('[data-action="add-charging"]');

    let form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "vehicleId", plugInCar.id);
    setValue(form, "date", "2026-11-20");
    setValue(form, "odometerKm", "7900");
    setValue(form, "kWh", "18.5");
    setValue(form, "totalAmount", "4.25");
    setValue(form, "chargerType", "home");
    setValue(form, "location", "Garage");
    await submit(form);

    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0][0].chargingSessions).toHaveLength(1);
    expect(document.body.textContent).toContain("18.5 kWh");

    click("[data-edit-charging]");
    form = document.querySelector<HTMLFormElement>(".modal form")!;
    setValue(form, "kWh", "20");
    await submit(form);
    expect(saved).toHaveBeenCalledTimes(2);
    expect(saved.mock.calls[1][0].chargingSessions[0].kWh).toBe(20);

    click("[data-delete-charging]");
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("charging session"));
    expect(saved.mock.calls[2][0].chargingSessions).toEqual([]);
  });

  it("adds, edits, and deletes fill-ups from the fuel tab", async () => {
    const saved = vi.mocked(saveDatabase);
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="fill-ups"]');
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
    click('[data-tab="fill-ups"]');

    expect(document.querySelector('[data-action="add-charging"]')).toBeNull();
    expect(document.body.textContent).toContain("Charging is available for plug-in hybrid and electric vehicles");
  });

  it("adds and edits maintenance and updates the vehicle's due-service summary", async () => {
    const saved = vi.mocked(saveDatabase);
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="cars"]');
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
    click('[data-tab="stats"]');
    const dueCard = [...document.querySelectorAll(".stat-card")].find((item) => item.textContent?.includes("Services due"));
    expect(dueCard?.querySelector("strong")?.textContent).toBe("0");

    click('[data-tab="cars"]');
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

    click('[data-tab="fill-ups"]');
    const fillUpVehicle = document.querySelector<HTMLSelectElement>('[data-filter="fillUpsVehicle"]')!;
    fillUpVehicle.value = car.id;
    fillUpVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const fillUpMonth = document.querySelector<HTMLSelectElement>('[data-filter="fillUpsMonth"]')!;
    fillUpMonth.value = "2026-10";
    fillUpMonth.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.body.textContent).toContain("12.0 L");
    expect(document.body.textContent).not.toContain("15.0 L");

    click('[data-tab="fill-ups"]');
    const chargingVehicle = document.querySelector<HTMLSelectElement>('[data-filter="chargingVehicle"]')!;
    chargingVehicle.value = plugInCar.id;
    chargingVehicle.dispatchEvent(new Event("change", { bubbles: true }));
    const chargeMonth = document.querySelector<HTMLSelectElement>('[data-filter="chargingMonth"]')!;
    chargeMonth.value = "2026-10";
    chargeMonth.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.body.textContent).toContain("10.0 kWh");
    expect(document.body.textContent).not.toContain("15.0 kWh");

    click('[data-tab="expenses"]');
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

    click('[data-tab="cars"]');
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
    click('[data-tab="fill-ups"]');

    expect(document.body.textContent).toContain("Connect a car first");
    expect(document.querySelector('[data-action="add-charging"]')).toBeNull();
    expect(document.querySelector('[data-action="add-fill-up"]')).toBeNull();
    click('[data-tab="expenses"]');
    expect(document.body.textContent).toContain("Connect a car first");
    expect(document.querySelector('[data-action="add-expense"]')).toBeNull();
    click('[data-tab="cars"]');
    expect(document.body.textContent).toContain("Start with your first car");
  });

  it("keeps maintenance costs separate from expense totals while linking to the maintenance log", async () => {
    const maintenance = createMaintenanceRecord({ vehicleId: car.id, date: "2026-11-12", odometerKm: 16000, category: "Oil change", cost: 50, provider: "", notes: "" }, "maintenance-cost");
    const expense = createExpense({ vehicleId: car.id, date: "2026-11-12", category: "Maintenance", amount: 50, notes: "" }, "expense-cost");
    await startApp(data({ vehicles: [car], maintenanceRecords: [maintenance], expenses: [expense] }));
    click('[data-tab="expenses"]');

    expect(document.body.textContent).toContain("Expense categories");
    expect(document.body.textContent).toContain("Maintenance is tracked separately");
    expect(document.querySelector('[data-tab="cars"]')).not.toBeNull();
    click('[data-tab="stats"]');
    expect(document.body.textContent).toContain("₱50.00");
    expect(document.body.textContent).not.toContain("₱100.00");
  });

  it("renders analytics sections and data-sufficiency guidance", async () => {
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="stats"]');
    expect(document.body.textContent).toContain("Monthly cost trend");
    expect(document.body.textContent).toContain("Spend by category");
    expect(document.body.textContent).toContain("Vehicle comparison");
    expect(document.body.textContent).toContain("Total cost of ownership");
    expect(document.body.textContent).toContain("Not enough data");
  });

  it("persists unit and appearance settings and can reset them", async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    await startApp(data({ vehicles: [car] }));
    click('[data-tab="settings"]');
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
    vi.unstubAllGlobals();
  });
});
