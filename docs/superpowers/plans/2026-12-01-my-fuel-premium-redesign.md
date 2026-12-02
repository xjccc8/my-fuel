# My Fuel Premium Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign My Fuel into a responsive premium local-first experience centered on per-vehicle interval and lifetime fuel economy.

**Architecture:** Keep the existing TypeScript/Vite application, domain model, IndexedDB persistence, and backup guarantees. Add a pure derived full-tank interval API, then reorganize the existing DOM-rendered views around a shared four-destination shell, a persistent in-session vehicle selection, and a coherent responsive CSS system.

**Tech Stack:** TypeScript, Vite, vanilla DOM templates, CSS, Vitest, jsdom, existing IndexedDB persistence. No new runtime or design-system dependency.

**Spec:** `docs/superpowers/specs/2026-12-01-my-fuel-premium-redesign-design.md`

## Global Constraints

- No accounts, telemetry, network sync, server-side storage, monetization, or AI-generated content.
- No change to canonical units, database format, backup/restore guarantees, or vehicle/record validation.
- No unsupported economy estimates for incomplete fuel intervals.
- Use four persistent top-level destinations: Overview, Fuel, Garage, Insights.
- On compact screens, use a labeled bottom navigation bar with four destinations. On wider screens, use a persistent side rail with the same names and order.
- Preserve keyboard dialog behavior, focus handling, system/light/dark themes, responsive affordances, and accessible names.
- Maintain at least 4.5:1 text contrast for normal-size text; keep controls at least 44 CSS px (prefer 48 px where layout permits).
- Avoid stock car imagery, decorative gauges, excessive glass effects, gradients, or dashboard cards without a user task.

## Review Focus

- Partial fills and full-tank intervals with same-day, duplicate-distance, or decreasing odometer records must never create a misleading economy result. **Task 1 test:** assert incomplete and invalid-distance intervals are omitted and partial liters accumulate only into a valid closing interval.
- Vehicle intervals must never mix across cars, including when records are interleaved or sorted by date. **Task 1 test:** interleave two vehicles with different odometer scales and assert distinct interval IDs, liters, distance, and economy.
- Empty garages and vehicles without enough data must offer a useful next action instead of showing zero or fabricated efficiency. **Task 3 test:** assert empty, baseline-only, and incomplete-interval states each show appropriate guidance and actions.
- Currency mismatch or unavailable analytics must not render as a successful zero-cost result in the new Insights layout. **Task 5 test:** retain the existing null-total and currency-notice assertions after moving the view.
- The new shell must not make keyboard, screen-reader, mobile, or offline/update states unreachable. **Tasks 2 and 6 tests:** assert named/current navigation, profile/settings access, dialog focus, responsive CSS affordances, and PWA status/update actions.

---

## File Map

- Modify `src/core.ts`: expose validated, derived completed fuel intervals, reusing current full-tank ordering and partial-fill rules.
- Modify `src/analytics.ts`: aggregate those intervals so existing analytics retain their current values without duplicating interval rules.
- Modify `src/main.ts`: replace the five-tab shell with four destinations; add in-session selected-vehicle state; render Overview, Fuel, Garage, Insights, and secondary Settings/profile flows while preserving existing actions.
- Modify `src/styles.css`: define the responsive premium visual system, shared shell, navigation variants, cards, charts, forms, and light/dark themes.
- Modify `tests/core.test.ts`: pin interval behavior at the domain boundary.
- Modify `tests/ui.test.ts`: cover the redesigned view flows and accessible affordances.
- Modify `tests/main.test.ts`: update startup assertions for the new default Overview while retaining persistence/import failure coverage.
- Update `README.md` and `docs/release-checklist.md` where the navigation or per-interval display changes user-facing guidance.

## Task 1: Derive completed fuel intervals

**Files:**
- Modify: `src/core.ts`
- Modify: `src/analytics.ts`
- Test: `tests/core.test.ts`

**Interfaces:**
- Produces `FuelEconomyInterval` with `vehicleId`, `startFillUpId`, `endFillUpId`, `fillUpIds`, `distanceKm`, `liters`, and `kmPerLiter`.
- Produces `completedFuelIntervals(fillUps: FillUp[], vehicleId?: string): FuelEconomyInterval[]`.
- `fillUpIds` contains the starting and closing full-tank records plus every partial fill-up included in that interval.

- [ ] **Step 1: Write failing interval tests**

Add tests proving:
- A full reading at 1,000 km, an 8 L partial at 1,100 km, and a closing full reading at 1,200 km with 12 L produces one interval with 200 km, 20 L, and 10 km/L; its IDs include all three records.
- Interleaved records for two vehicles, including same-day readings ordered by odometer, produce separate intervals and never combine odometers or liters.
- A baseline full tank and an unfinished interval produce no result.
- Equal and decreasing odometer closures produce no result; each closing full tank becomes the baseline for the next interval, matching current aggregation behavior.
- `deriveAnalytics` retains its existing lifetime efficiency and distance from the same complete intervals after its aggregate helper is refactored.

- [ ] **Step 2: Run the targeted tests and confirm the new API is missing**

Run: `npm test -- core.test.ts`

Expected: FAIL because `completedFuelIntervals` is not exported.

- [ ] **Step 3: Implement `completedFuelIntervals` and reuse it in analytics**

Add `completedFuelIntervals` in `src/core.ts`, reusing the current per-vehicle grouping and `date`, then `odometerKm` ordering. Accumulate all liters after the previous full tank through the closing full tank. Emit only intervals with positive distance and liters; do not persist calculated values. Replace the duplicate fuel interval aggregation in `src/analytics.ts` with totals derived from this helper so existing analytics retain their current behavior.

- [ ] **Step 4: Run the domain tests**

Run: `npm test -- core.test.ts`

Expected: PASS, including all existing core tests.

- [ ] **Step 5: Commit the interval API**

```bash
git add src/core.ts src/analytics.ts tests/core.test.ts
git commit -m "feat: derive completed fuel intervals" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 2: Build the shared shell and navigation

**Files:**
- Modify: `src/main.ts`
- Modify: `src/styles.css`
- Test: `tests/ui.test.ts`
- Test: `tests/main.test.ts`

**Interfaces:**
- Top-level views are `overview`, `fuel`, `garage`, and `insights`; `settings` is a secondary view opened from a labeled profile/settings control.
- `selectedVehicleId: string | null` is in-memory UI state. Initialize it to the first vehicle after data loads, preserve it while navigating, and fall back to the first remaining vehicle after deletion. Do not add a persistence field.
- The shared header owns the selected-vehicle switcher, profile/settings action, and existing PWA status/update action.

- [ ] **Step 1: Update navigation tests**

Change the existing navigation test to assert the four labeled destinations in order, exactly one active destination with `aria-current="page"`, a named profile/settings control, and reachable PWA status/update actions. Update `tests/main.test.ts` so startup renders the default Overview only after saved data finishes loading.

- [ ] **Step 2: Run UI and startup tests and confirm the old route assertions fail**

Run: `npm test -- ui.test.ts main.test.ts`

Expected: FAIL against the current five-tab shell and Cars-first startup assertion.

- [ ] **Step 3: Implement the shared shell and responsive navigation**

Update `render`, view state, route dispatch, and event handlers in `src/main.ts`. Keep the PWA status, update action, and page-heading focus behavior. Implement labeled mobile bottom navigation and a desktop side rail with the same four destinations.

- [ ] **Step 4: Add shared visual tokens and base layout**

In `src/styles.css`, define graphite/warm-ivory surfaces, evergreen/petrol accent, restrained warm-metal highlight, typography and spacing tokens, consistent non-emoji line icons, and light/dark variants. Keep focus rings and existing reduced-motion behavior.

- [ ] **Step 5: Run UI and startup tests**

Run: `npm test -- ui.test.ts main.test.ts`

Expected: PASS with no old tab destinations exposed as top-level navigation.

- [ ] **Step 6: Commit the shared shell**

```bash
git add src/main.ts src/styles.css tests/ui.test.ts tests/main.test.ts
git commit -m "feat: add focused four-destination shell" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 3: Implement the efficiency-cockpit Overview

**Files:**
- Modify: `src/main.ts`
- Modify: `src/styles.css`
- Test: `tests/ui.test.ts`

**Interfaces:**
- `renderOverview()` uses the current `selectedVehicleId`, `lifetimeMetrics(fillUps, vehicleId)`, `completedFuelIntervals(fillUps, vehicleId)`, and existing preference formatters.
- The visible primary action opens the fill-up form preselected to the active vehicle.
- The vehicle switcher changes only the active view context; it does not mutate vehicle or record data.

- [ ] **Step 1: Write failing Overview tests**

Assert:
- With completed intervals, the selected vehicle's lifetime economy, interval count, latest interval result, current odometer, recent fill-ups, and add-fill-up action are shown.
- Switching between two vehicles updates every vehicle-specific metric and recent-record list without mixing data.
- The trend appears only with sufficient real interval data and includes a text summary; Overview cost/service context has a reachable action without competing with the fill-up action.
- With no vehicles, show one clear add-vehicle action; with a baseline or incomplete interval, show no fabricated economy and explain the next step.
- The selected vehicle remains selected across top-level navigation and falls back safely after vehicle deletion.

- [ ] **Step 2: Run UI tests and confirm the Overview behavior is absent**

Run: `npm test -- ui.test.ts`

Expected: FAIL because the app currently lands on the Cars view and has no cockpit metrics or vehicle switcher.

- [ ] **Step 3: Implement `renderOverview()`**

Lead with lifetime economy and completed interval count. Show the latest interval and comparison only when both current and previous results exist. Use a labeled trend only when real interval data exists. Keep the recent list short and supporting cost/service information secondary.

- [ ] **Step 4: Run the UI tests**

Run: `npm test -- ui.test.ts`

Expected: PASS for empty, one-car, and multi-car Overview flows.

- [ ] **Step 5: Commit the Overview**

```bash
git add src/main.ts src/styles.css tests/ui.test.ts
git commit -m "feat: center overview on vehicle economy" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 4: Redesign Fuel history and charging

**Files:**
- Modify: `src/main.ts`
- Modify: `src/styles.css`
- Test: `tests/ui.test.ts`

**Interfaces:**
- The Fuel view reads `completedFuelIntervals(fillUps, selectedVehicleId)` and associates each interval result with its `endFillUpId`.
- A completed interval result is formatted using existing volume, distance, and fuel-efficiency preferences.
- Partial records in a completed interval are labeled as included in the interval ending at the corresponding full-tank record; incomplete partial records are labeled as still accumulating.

- [ ] **Step 1: Write failing Fuel-history tests**

Assert the closing full-tank record shows the derived economy; included partials do not get independent economy values; an initial baseline and incomplete interval show no result; saving a fill-up refreshes the displayed interval and lifetime metrics through existing persistence; vehicle and month filters remain effective; charging remains separate and available only for compatible vehicles.

- [ ] **Step 2: Run the targeted UI tests and confirm the interval display is absent**

Run: `npm test -- ui.test.ts`

Expected: FAIL because current fill-up rows show record values only.

- [ ] **Step 3: Implement the focused Fuel journal**

Render clear full-tank interval summaries in the chronological record list, preserve all edit/delete/filter actions, and give charging its own labeled subview within Fuel. Reuse existing charging compatibility rules and persistence paths.

- [ ] **Step 4: Run the UI tests**

Run: `npm test -- ui.test.ts`

Expected: PASS for economy display, partial-fill messaging, filters, charging access, and record actions.

- [ ] **Step 5: Commit Fuel history**

```bash
git add src/main.ts src/styles.css tests/ui.test.ts
git commit -m "feat: show economy by completed fill-up interval" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 5: Reorganize Garage, Insights, expenses, and settings

**Files:**
- Modify: `src/main.ts`
- Modify: `src/styles.css`
- Test: `tests/ui.test.ts`
- Test: `tests/main.test.ts`

**Interfaces:**
- `renderGarage()` owns the vehicle list, vehicle management actions, and maintenance log.
- `renderInsights()` owns economy summaries, vehicle comparison, cost trend/category analysis, and TCO.
- Expense create/edit/delete and filters remain reachable through Overview context and a clearly labeled Costs section within Insights.
- `renderSettings()` remains reachable from the profile/settings control and retains all preference, privacy, import/export, backup, reset, and delete actions.

- [ ] **Step 1: Update and add failing preservation tests**

Assert vehicle CRUD, maintenance history, and service status remain available in Garage; vehicle selection stays consistent between Garage and Overview; expense create/edit/delete and category filtering remain available in Insights; vehicle/record summaries link to relevant data; Insights preserve monthly costs, category totals, cost-per-distance, vehicle comparison, and TCO; the UI shows an explicit currency/data-sufficiency message instead of a zero-shaped cost total when currencies differ; settings remain reachable and preserve theme, units, currency confirmation, backup, restore, CSV, reset, and clear-data actions. Keep the existing analytics null-total and currency-notice assertions in `tests/core.test.ts` passing.

- [ ] **Step 2: Run the UI tests and confirm old route assumptions fail**

Run: `npm test -- ui.test.ts`

Expected: FAIL for old top-level Expenses/Stats/Settings tabs and any moved-view selectors.

- [ ] **Step 3: Implement Garage and maintenance hierarchy**

Keep vehicle cards focused on identity, lifetime economy, odometer, and service status. Keep maintenance history and vehicle management actions discoverable without crowding the cards.

- [ ] **Step 4: Implement Insights and Costs hierarchy**

Prioritize fuel economy and vehicle comparison, then provide costs, monthly trend, category totals, TCO, and accessible data-sufficiency messages. Keep expense forms and record actions available.

- [ ] **Step 5: Move Settings behind the profile/settings entry**

Preserve all settings and data workflows without adding a fifth primary destination. Keep destructive actions explicitly labeled and confirmed.

- [ ] **Step 6: Run UI and startup tests**

Run: `npm test -- ui.test.ts main.test.ts`

Expected: PASS with all existing data and record-management capabilities reachable.

- [ ] **Step 7: Commit supporting pages**

```bash
git add src/main.ts src/styles.css tests/ui.test.ts tests/main.test.ts
git commit -m "feat: reorganize garage insights and settings" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task 6: Responsive/accessibility polish and release verification

**Files:**
- Modify: `src/styles.css`
- Modify: `tests/ui.test.ts`
- Modify: `README.md`
- Modify: `docs/release-checklist.md`

- [ ] **Step 1: Add accessibility/responsive regression assertions**

Update the current navigation, contrast, dialog-focus, and control-name assertions. Verify reduced-motion styles, both themes, four-destination focus/current state, and CSS touch targets.

- [ ] **Step 2: Refine mobile and desktop presentation**

Tune the four-item bottom bar, desktop side rail, switcher placement, chart labels, card density, form layouts, and data-empty states. Keep all labels readable and controls reachable without hover.

- [ ] **Step 3: Update user and release documentation**

Describe the new navigation, how completed full-to-full economy results relate to partial fills, and the preserved local-only/backup limitations. Update the automated test count to the verified result.

- [ ] **Step 4: Run the complete test suite**

Run: `npm test`

Expected: all tests pass, including interval, UI, persistence, portability, analytics, and PWA tests.

- [ ] **Step 5: Run type-check and production build**

Run: `npm run build`

Expected: TypeScript compilation and Vite production build succeed.

- [ ] **Step 6: Verify the running app at mobile and desktop widths**

Run: `npm run dev`, then use the browser to inspect 320 px, 390 px, tablet, and desktop widths for horizontal overflow; exercise vehicle switching, fill-up creation, interval rendering, Insights, Garage, Settings/backup, and theme changes. Confirm no console errors and stop the server after verification.

Expected: all primary and supporting workflows remain usable without overflow or console errors.

- [ ] **Step 7: Commit documentation and final refinements**

```bash
git add src/styles.css tests/ui.test.ts README.md docs/release-checklist.md docs/superpowers/specs/2026-12-01-my-fuel-premium-redesign-design.md docs/superpowers/plans/2026-12-01-my-fuel-premium-redesign.md
git commit -m "feat: finish premium My Fuel redesign" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

## Task Dependencies

- Task 1 precedes Tasks 3 and 4 because both Overview and Fuel render derived interval results.
- Task 2 precedes Tasks 3, 4, and 5 because it establishes routing, selected-vehicle state, and shared layout.
- Tasks 3, 4, and 5 run in plan order because they modify the same shared view, style, and UI test files.
- Tasks 3, 4, and 5 precede Task 6 because the final visual/accessibility pass checks the complete navigation and all moved workflows.
