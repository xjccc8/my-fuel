# My Fuel

A local-first vehicle tracker for fuel economy, charging, expenses, and maintenance.

## Run

```powershell
cd .\my-fuel
npm install
npm test
npm run build
npm run dev
```

Vehicle, fill-up, expense, charging, and maintenance records are stored in browser IndexedDB. Existing legacy records remain supported through one-time migration from per-entity `localStorage` keys. The app has no account, API, telemetry, or server-side user-data storage. The app supports per-entity CSV export/import and versioned JSON backup/restore for all current local entities.

The local data layer stores one validated database snapshot so related changes and restores are written atomically. Existing per-entity localStorage data is migrated on first load. Backups and CSV imports are validated before they are merged, including record IDs and vehicle references. Fuel economy uses complete full-tank intervals, accumulates partial fill-ups between those intervals, and calculates each vehicle independently.

## App navigation

- **Overview** focuses on the selected vehicle's lifetime and latest completed fuel economy, recent fill-ups, and supporting cost and service context. Use the active-car switcher to change vehicles without mixing their records.
- **Fuel** contains the fill-up journal and a separate charging view. Economy is shown only when a later full-tank fill-up closes an interval; partial fill-ups add to that interval's fuel total but do not receive a standalone economy result. Unfinished intervals show no estimate.
- **Garage** contains vehicle profiles and maintenance records.
- **Insights** contains vehicle comparisons, economy summaries, expenses, cost trends, and total cost of ownership.
- **Settings** is available from the shared profile/settings action and retains appearance, unit, currency, privacy, import/export, backup/restore, and local-data controls.

## Offline and backup limitations

- The app is installable as a PWA and uses a browser service worker and cache for offline app-shell reloads. It does not provide cross-device or server-side sync.
- Vehicle, fill-up, expense, charging, maintenance, preferences, and backup data remain in browser storage; My Fuel has no account, telemetry, API, or personal-record network transmission.
- The primary database is IndexedDB. Legacy per-entity localStorage records are migrated once; a failed migration or write leaves the prior snapshot intact.
- JSON backups and CSV exports contain personal vehicle and record data. Keep exported files private and do not place them in a shared or unencrypted location.
- Restores are all-or-nothing from the user's perspective: backup and CSV imports are previewed and validated before the canonical database snapshot is replaced or merged. Failed imports or writes leave prior snapshots intact.
- Clearing browser data, uninstalling browser storage, or losing the device can remove local records. Back up before clearing app data or changing browsers.

## Local features

- Vehicle profiles with in-session active-car switching and confirmed deletion.
- Fill-up history with full-to-full interval economy, partial-fill explanations, and confirmed record deletion.
- Separate charging records for compatible vehicles.
- Maintenance history and service status.
- Expense tracking with monthly/category summaries, cost-per-distance analysis, and total cost of ownership.
- Per-vehicle lifetime odometer and economy summaries; odometers advance to the highest recorded fill-up kilometre without lowering manual readings.
- Display preferences for theme, distance, volume, fuel and energy efficiency, and database currency.
- CSV import/export for vehicles, fill-ups, expenses, charging, and maintenance, plus versioned JSON backup/restore with local vehicle-reference validation.
