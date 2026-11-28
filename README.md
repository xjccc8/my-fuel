# My Fuel

Phase 1 local-first vertical slice for the privacy-first vehicle tracker described in `..\MY_FUEL_MASTER_BLUEPRINT.md`.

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

## Offline and backup limitations

- The app is installable as a PWA and uses a browser service worker and cache for offline app-shell reloads. It does not provide cross-device or server-side sync.
- Vehicle, fill-up, expense, charging, maintenance, preferences, and backup data remain in browser storage; My Fuel has no account, telemetry, API, or personal-record network transmission.
- The primary database is IndexedDB. Legacy per-entity localStorage records are migrated once; a failed migration or write leaves the prior snapshot intact.
- JSON backups and CSV exports contain personal vehicle and record data. Keep exported files private and do not place them in a shared or unencrypted location.
- Restores are all-or-nothing from the user's perspective: backup and CSV imports are previewed and validated before the canonical database snapshot is replaced or merged. Failed imports or writes leave prior snapshots intact.
- Clearing browser data, uninstalling browser storage, or losing the device can remove local records. Back up before clearing app data or changing browsers.

Current local features:

- Vehicle creation and confirmed deletion.
- Fill-up and expense creation and confirmed deletion.
- Local statistics for total cost, record counts, estimated L/100 km, lifetime distance, and lifetime km/L.
- Cent-precision cost totals and calendar-month cost summaries.
- Controlled oil-service types (full synthetic, semi-synthetic, conventional/mineral, high-mileage, EV/no engine oil, or other).
- Vehicle odometers advance automatically to the highest recorded fill-up kilometre without lowering manual readings.
- Per-vehicle lifetime odometer and economy summaries.
- CSV portability for vehicles, fill-ups, and expenses.
- Versioned JSON backup/restore with local vehicle-reference validation.
