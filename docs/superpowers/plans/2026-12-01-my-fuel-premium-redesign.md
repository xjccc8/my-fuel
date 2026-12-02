# My Fuel Premium Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign My Fuel around per-vehicle lifetime and completed-interval fuel economy.

**Architecture:** Keep the existing TypeScript/Vite PWA, domain model, IndexedDB persistence, and backup guarantees. Derive interval results from existing records, then reorganize the app into four primary destinations with a shared responsive shell.

**Tech Stack:** TypeScript, Vite, vanilla DOM templates, CSS, Vitest, jsdom, IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-01-my-fuel-premium-redesign-design.md`

## Global Constraints

- No accounts, telemetry, sync, server-side storage, or new runtime dependencies.
- Do not change canonical units, database format, backup guarantees, or record validation.
- Do not show economy for incomplete or invalid intervals.
- Keep Overview, Fuel, Garage, and Insights as the four primary destinations.
- Preserve keyboard access, focus, themes, reduced motion, offline status, and data workflows.
- Maintain 4.5:1 text contrast and 44 CSS px minimum touch targets.

## Review Focus

- Partial fills and invalid odometer intervals must not produce misleading economy. Test incomplete, equal-distance, and decreasing-distance cases.
- Interleaved records must not mix vehicles. Test separate interval results for two vehicles.
- Empty and incomplete data states must not show zero or fabricated efficiency. Test no vehicle, baseline-only, and incomplete-interval views.
- Currency mismatches must not appear as zero costs. Preserve existing null and currency-notice assertions.
- Navigation must not hide keyboard, PWA, or backup actions. Test accessible current navigation, dialogs, and settings access.

## File Map

- `src/core.ts`, `src/analytics.ts`: derive completed intervals and retain existing aggregate results.
- `src/main.ts`: shared navigation, selected-vehicle state, and page flows.
- `src/styles.css`: responsive layout and light/dark visual system.
- `tests/core.test.ts`, `tests/ui.test.ts`, `tests/main.test.ts`: domain, UI, and startup coverage.
- `README.md`, `docs/release-checklist.md`: user and release guidance.

## Tasks

### Task 1: Derive completed fuel intervals

**Files:** `src/core.ts`, `src/analytics.ts`, `tests/core.test.ts`

- [ ] Test a full reading at 1,000 km, an 8 L partial at 1,100 km, and a full reading at 1,200 km. Expect one 200 km, 20 L, 10 km/L interval containing all three record IDs.
- [ ] Test interleaved vehicles, baseline-only and incomplete intervals, and equal/decreasing odometer readings.
- [ ] Implement and export `completedFuelIntervals(fillUps: FillUp[], vehicleId?: string): FuelEconomyInterval[]`. Each result includes vehicle ID, start/end fill-up IDs, included fill-up IDs, distance, liters, and km/L.
- [ ] Refactor `deriveAnalytics` to reuse the interval calculation without changing aggregate values.
- [ ] Run `npm test -- core.test.ts`.

### Task 2: Add the shared shell and navigation

**Files:** `src/main.ts`, `src/styles.css`, `tests/ui.test.ts`, `tests/main.test.ts`

- [ ] Test four labeled destinations, current-page state, settings access, PWA status, and default Overview after data loads.
- [ ] Add Overview, Fuel, Garage, and Insights navigation; keep Settings as a secondary view.
- [ ] Keep selected vehicle in UI memory, initialize it after loading, and select the first remaining vehicle after deletion.
- [ ] Add mobile bottom navigation and a desktop side rail. Preserve focus and update behavior.
- [ ] Run `npm test -- ui.test.ts main.test.ts`.

### Task 3: Build Overview and Fuel

**Files:** `src/main.ts`, `src/styles.css`, `tests/ui.test.ts`

- [ ] Test selected-vehicle metrics, switching, empty/insufficient states, and fill-up actions.
- [ ] Show lifetime economy, completed interval count, latest interval, and recent records without fabricated results.
- [ ] Show each interval result only on its closing full-tank record; identify partial fills as included or still accumulating.
- [ ] Keep charging separate and preserve filters and record actions.
- [ ] Run `npm test -- ui.test.ts`.

### Task 4: Reorganize Garage, Insights, and Settings

**Files:** `src/main.ts`, `src/styles.css`, `tests/ui.test.ts`, `tests/main.test.ts`

- [ ] Test vehicle and maintenance actions in Garage; costs, category filters, comparison, and TCO in Insights; and all existing settings and data tools.
- [ ] Preserve expense, maintenance, import/export, backup/restore, reset, and confirmed deletion workflows.
- [ ] Keep null analytics and currency mismatch messaging; do not replace unavailable values with zero.
- [ ] Run `npm test -- ui.test.ts main.test.ts`.

### Task 5: Responsive and release verification

**Files:** `src/styles.css`, `tests/ui.test.ts`, `README.md`, `docs/release-checklist.md`

- [ ] Verify 320 px and desktop layouts, contrast, focus, dialog behavior, themes, reduced motion, and touch targets.
- [ ] Update user guidance for navigation, interval results, local storage, and backups.
- [ ] Run `npm test` and `npm run build`.
- [ ] Preview the production PWA; verify navigation, key data workflows, offline app-shell reload, and no horizontal overflow.

## Dependencies

- Task 1 is required by Overview and Fuel interval results.
- Task 2 is required by Overview, Fuel, Garage, and Insights navigation.
- Tasks 1-4 must be complete before release verification.
