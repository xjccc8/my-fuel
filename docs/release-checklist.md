# Release Checklist

## Verified release scenario

- Created one combustion vehicle and one electric vehicle.
- Recorded two full-tank fill-ups for the combustion vehicle.
- Recorded a charging session for the electric vehicle.
- Recorded an expense and a maintenance record.
- Edited vehicle details and verified the edited values and calculated economy/service status.
- Exported vehicle/CSV and JSON backup data from the browser UI.
- Cleared browser storage to simulate a fresh profile.
- Restored a validated JSON backup and verified both vehicles and their records returned.
- Reloaded the production PWA while offline and verified the app shell and restored local data remained available.
- Switched the active car on Overview and opened a vehicle's Overview directly from Garage.
- Verified the Fuel charging view, Insights cost view, and Settings backup controls remain reachable.
- Changed between light and dark themes and verified each applied.
- Inspected Overview, Fuel, Garage, Insights, and Settings at 320, 390, 768, 1024, and 1440 CSS px; document width did not exceed the viewport.
- Confirmed full-to-full economy is tied to the closing fill-up, partial fills are included in the interval, and unfinished intervals do not show estimates.
- Cleared the temporary browser records created for this verification.

## Automated verification

- `npm.cmd test`: 5 test files, 87 tests passed.
- `npm.cmd run build`: TypeScript compilation and Vite production build passed.
- `npm.cmd vite preview --host 127.0.0.1 --port 4173`: `/` and `/sw.js` both returned HTTP 200.

## Privacy and data integrity review

- Source review found no personal-record fetch, analytics, telemetry, WebSocket, beacon, or server-side upload call.
- Exports are browser-generated local downloads. JSON and CSV files must be handled as sensitive personal data.
- The canonical database uses one IndexedDB snapshot and atomic transaction writes. Failed writes preserve the previous complete snapshot.
- Backup previews validate schema, currency, IDs, and vehicle references before commit. CSV imports also validate record structure and references.
- Failed imports and failed IndexedDB writes must leave prior snapshots intact; the storage and main-process tests cover these failure paths.

## Release limitations

- PWA/offline support caches the app shell and assets; it is not server-side availability or cross-device synchronization.
- IndexedDB availability and data retention depend on the browser and browser-data settings.
- Clearing site data, private browsing policies, storage eviction, device loss, or browser reset can remove local records.
- Backups and CSV files do not encrypt personal data at rest. Users are responsible for secure storage and transfer.
