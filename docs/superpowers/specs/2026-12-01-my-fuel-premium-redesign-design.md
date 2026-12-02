# My Fuel Premium Redesign

**Status:** Approved by user
**Scope:** Redesign the existing local-first PWA and its navigation.

## Intent

Make fuel economy easy to understand for each vehicle, while keeping fuel, charging, costs, maintenance, and settings accessible. The app should feel polished and welcoming without unnecessary decoration.

## Goals

- Lead with selected-vehicle lifetime economy and the latest completed interval.
- Make vehicle switching and adding a fill-up easy.
- Organize fuel, charging, garage, insights, and settings without removing existing workflows.
- Provide responsive, accessible light and dark themes.

## Non-goals and constraints

- No accounts, telemetry, sync, server-side storage, monetization, or generated content.
- Do not change units, storage format, validation, backup guarantees, or full-tank interval rules.
- Never show an economy estimate for an incomplete or invalid interval.
- Preserve keyboard and dialog behavior, focus handling, reduced motion, and offline app-shell support.

The app is a client-side PWA using IndexedDB for records. Fuel economy is calculated per vehicle from complete full-tank intervals. Partial fills contribute to the next completed interval; the first full tank is a baseline.

## Approaches

1. **Efficiency cockpit with a vehicle switcher (selected).** Focus on one vehicle's economy and primary fill-up action, while keeping vehicle switching visible.
2. **Garage-first overview.** Show every vehicle's metrics at once; this becomes crowded as the garage grows.
3. **Fuel journal.** Lead with fill-up history; this is less useful for at-a-glance costs, service, and multi-vehicle context.

The selected approach keeps the primary fuel story prominent and the garage easy to reach.

## Navigation and views

Use four primary destinations: **Overview**, **Fuel**, **Garage**, and **Insights**. Use labeled bottom navigation on compact screens and a side rail on wider screens. Keep the vehicle switcher in the shared header and put settings, privacy, and data tools behind a clearly labeled profile/settings control.

- **Overview:** selected vehicle, lifetime economy, latest completed interval, recent fill-ups, and a primary fill-up action. Explain what data is needed when no result is available.
- **Fuel:** chronological fill-ups, with economy shown only on the full-tank record that completes an interval. Keep charging distinct.
- **Garage:** vehicle management, economy, odometer, service status, and maintenance history.
- **Insights:** economy and trends first, then costs, vehicle comparison, and total cost of ownership.
- **Settings:** preserve theme, units, currency, privacy, backup/restore, CSV, reset, and data deletion.

## Visual and accessibility direction

Use restrained graphite and warm ivory surfaces, evergreen or petrol accents, clear typography, tabular numerals, and consistent icons. Avoid stock car imagery, decorative gauges, excessive glass effects, gradients, and placeholder data.

Maintain at least 4.5:1 contrast for normal text and 44 CSS px touch targets (48 px where practical). Keep focus indicators visible, use semantic labels, and respect reduced-motion settings.

## Implementation boundaries

Primary files are `src/main.ts`, `src/styles.css`, and focused tests. Add a pure interval helper only if the existing analytics API cannot provide completed interval results. Keep derived economy out of persisted records. Do not add runtime dependencies or change storage without a demonstrated need.

## Acceptance criteria

1. Overview shows selected-vehicle lifetime economy, the latest completed interval when available, and a fill-up action.
2. Switching vehicles never mixes their records or metrics.
3. Economy appears only for valid completed intervals and includes intervening partial fills.
4. All record and data-management workflows remain accessible.
5. Layout works from 320 px through desktop without horizontal overflow; keyboard, focus, reduced motion, themes, contrast, and dialogs remain usable.
6. Empty or insufficient data states do not show fabricated values.
7. Tests, type-checking, and production build pass.

## References

- [Apple Human Interface Guidelines: Charting data](https://developer.apple.com/design/human-interface-guidelines/charting-data)
- [Material Design 3: Navigation bar](https://m3.material.io/components/navigation-bar/guidelines)
- [Material Design: Accessibility and structure](https://m3.material.io/foundations/designing/structure)
