# My Fuel Premium Redesign

**Status:** Approved by user
**Scope:** End-to-end visual and navigation redesign of the existing local-first PWA.

## Intent

Make My Fuel feel like a polished, premium companion for drivers of any vehicle type, while keeping the main job unmistakable: understand fuel economy for each completed fill-up interval and over the life of each car. The experience should feel confident and welcoming without advertising luxury, charging users, or filling space with decorative or generated-looking content.

## Goals

- Put the selected vehicle's lifetime fuel economy and latest completed interval result at the center of the home screen.
- Make switching among multiple vehicles immediate and keep the active vehicle context clear.
- Make adding a fill-up the easiest primary action.
- Organize supporting fuel, charging, cost, maintenance, insights, and settings flows so they remain discoverable without competing with fuel tracking.
- Establish a responsive, accessible visual system that feels premium across family vehicles, work vehicles, and performance cars.
- Retain useful interactions: clear selection, saved/updated feedback, purposeful transitions, and direct routes from insights to relevant records.

## Non-goals

- No accounts, telemetry, network sync, server-side storage, monetization, or AI-generated content.
- No change to canonical units, database format, backup/restore guarantees, or vehicle/record validation.
- No unsupported economy estimates for incomplete fuel intervals.
- No stock-car imagery, decorative gauges, excessive glass effects, gradients, or dashboard cards without a user task.

## Current constraints and relevant behavior

- The app is a client-side PWA using IndexedDB as its canonical local database, with preferences and data portability already implemented.
- `src/main.ts` currently renders five tab destinations and all primary forms, record lists, import/export actions, and update status. `src/styles.css` contains the responsive layout, themes, and component styles.
- Existing views cover vehicles, fill-ups and charging, expenses, maintenance, insights, and preferences/privacy.
- Fuel economy is based on complete full-tank intervals per vehicle. Partial fill-ups between full tanks contribute their volume to the next completed interval. The first full tank is a baseline; an incomplete interval must not show a fabricated result.
- Preserve existing keyboard dialog behavior, focus handling, system/light/dark themes, responsive affordances, and accessible names. Existing UI tests assert navigation, modal, theme, and contrast behavior.

## Approaches considered

1. **Efficiency cockpit — selected.** A selected vehicle is the focus; lifetime economy, latest completed interval, and the fill-up action lead. This gives the fastest answer to the app's primary question. To avoid a single-car bias, incorporate the garage direction's always-visible multi-car switcher.
2. **Considered garage.** Show every vehicle and its lifetime/latest economy on the landing page. This is strong for multi-car households but makes the primary fuel story less prominent as the garage grows.
3. **Fuel journal.** Make the chronological interval-by-interval log the landing page, with lifetime economy compactly pinned above. This is excellent for reviewing fill-ups but less useful as an at-a-glance home for costs, service, and multiple vehicles.

The chosen combination is the **Efficiency cockpit with the Considered garage's multi-car switcher**. The fuel journal remains the organizing pattern for the Fuel destination.

## Proposed navigation and page structure

Use four persistent top-level destinations:

1. **Overview** — default landing page and selected-vehicle cockpit.
2. **Fuel** — fill-up history with completed interval economy; charging is a clearly separated subview for compatible vehicles.
3. **Garage** — all vehicles, add/edit/delete flows, vehicle details, and maintenance history.
4. **Insights** — fuel economy, costs, monthly trend, category spend, vehicle comparison, TCO, and data-sufficiency explanations.

Preferences, privacy, backup/restore, CSV portability, and destructive data actions remain reachable from a clearly labeled profile/settings entry in the app header. Expenses remain reachable from relevant vehicle/overview context and from Insights; do not remove or make existing record-management actions unreachable.

On compact screens, use a labeled bottom navigation bar with four destinations. On wider screens, use a persistent side rail with the same names and order. The selected vehicle switcher remains in the shared header and is available from every relevant destination.

## Screen behavior

### Overview

- Show a compact branded header, active vehicle switcher, and primary “Log fill-up” action.
- Lead with **Lifetime fuel economy** in the user's selected unit and explain the number of completed intervals behind it.
- Show the latest completed interval result and its change from the prior interval only when both values exist.
- Show a restrained trend visualization only when enough real interval data exists; include a text summary and do not render placeholder data as real.
- Show a short recent-fill-up list and concise vehicle facts. Keep maintenance due and cost context secondary and actionable.
- For no vehicles, provide one clear add-vehicle action. For insufficient interval data, explain the next record needed.

### Fuel

- List fill-ups by date with the calculated economy attached to the full-tank entry that closes a valid interval.
- Mark partial fill-ups as included in the accumulating interval; do not assign them an independent economy result.
- Keep vehicle and period filters visible and easy to reset. For plug-in hybrid/electric vehicles, present charging records in a distinct, clearly named subview.
- Saving a fill-up updates odometer, interval result (when complete), and lifetime economy without changing existing persistence semantics.

### Garage

- Show vehicle cards with name, powertrain, lifetime economy, odometer, and concise service status.
- Make the multi-vehicle switcher and vehicle selection consistent with Overview.
- Keep create, edit, confirmed delete, maintenance history, and service actions discoverable without crowding each card.

### Insights

- Prioritize per-vehicle fuel economy and interval trend over secondary cost analysis.
- Keep charging efficiency distinct from fuel economy. Preserve existing monthly costs, category totals, cost-per-distance, vehicle comparison, TCO, and currency/data-sufficiency messaging.
- Link summary values to their relevant vehicle or record list.

### Settings and data

- Preserve theme, units, currency, privacy, backup/restore, CSV import/export, preference reset, and local-data deletion behaviors.
- Make the local-only storage and backup responsibility clear without repeating large privacy notices on every screen.

## Visual system

- **Direction:** restrained automotive premium—graphite and warm ivory foundations, deep evergreen/petrol as the primary accent, with a small warm-metal highlight for hierarchy. Support both light and dark themes.
- Use a disciplined type scale, tabular numerals for measurements, generous but efficient spacing, consistent line icons, and a small set of surface treatments.
- Use color for meaning, never as the only signal. Avoid stock car photos and model-specific styling so the product fits every driver and vehicle.
- Keep motion short and functional (vehicle switching, navigation, saved state); respect reduced-motion preferences.
- Preserve clear focus indicators, semantic headings/landmarks, labeled controls, and touch targets of at least 44 CSS px (prefer 48 px where layout permits). Maintain at least 4.5:1 text contrast for normal-size text.

## Implementation boundaries

- Primary files: `src/main.ts`, `src/styles.css`, and focused tests in `tests/ui.test.ts` and analytics/core tests.
- Add a pure, testable interval-result helper if the current aggregate analytics API cannot provide each completed interval. Reuse the current full-tank/partial-fill rules; keep results derived, not persisted.
- No new runtime or design-system dependency is required. Keep data/storage modules unchanged unless a proven behavior gap requires a separate proposal.
- Update README or release-checklist guidance only where the redesign changes user-facing navigation or interval-result interpretation.

## Acceptance criteria

1. On first load with a saved vehicle selected, the user can identify its lifetime fuel economy, latest completed interval, and add-fill-up action without navigating away.
2. The vehicle switcher works with one, two, and many cars; switching never mixes interval histories or displayed metrics.
3. Interval results are correct per vehicle, attach only to a valid closing full-tank fill-up, include intervening partial-fill volumes, and remain absent for baseline/incomplete/invalid-distance intervals.
4. The four destinations have explicit accessible labels and current-state indication; every existing record and data-management workflow remains reachable.
5. Layouts work from 320 px mobile width through desktop, with no horizontal overflow; keyboard focus, dialogs, reduced motion, theme preference, and contrast remain accessible.
6. Light and dark themes remain polished; no decorative placeholder data or unsupported economy values are shown.
7. All existing tests, new focused interval/UI tests, type-check, and production build pass.

## References

- [Apple Human Interface Guidelines: Charting data](https://developer.apple.com/design/human-interface-guidelines/charting-data) — contextual summaries, clear annotations, and consistent chart styling.
- [Material Design 3: Navigation bar](https://m3.material.io/components/navigation-bar/guidelines) — labeled top-level destinations and responsive mobile navigation.
- [Material Design: Accessibility and structure](https://m3.material.io/foundations/designing/structure) — clear hierarchy, visible controls, and appropriately sized touch targets.
