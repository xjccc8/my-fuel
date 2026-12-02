# Release Checklist

## Application checks

- [ ] Create a combustion vehicle and an electric vehicle.
- [ ] Add two full-tank fill-ups for the combustion vehicle, plus charging, an expense, and maintenance records.
- [ ] Edit vehicle details and confirm odometer, economy, and service status remain correct.
- [ ] Export CSV and JSON files, clear browser storage, restore the JSON backup, and verify all records return.
- [ ] Load the production PWA online, then reload it offline and confirm the app shell and local records are available.

## Automated checks

- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Preview the production build with `npx vite preview --host 127.0.0.1 --port 4173`; verify `/` and `/sw.js` return HTTP 200.

## Privacy and data integrity

- [ ] Confirm records stay in browser storage and are not uploaded.
- [ ] Confirm backup and CSV imports validate data before applying changes.
- [ ] Confirm failed imports or writes leave existing records intact.
- [ ] Remind users that exports contain personal data and should be stored securely.

## Known limitations

- Offline support caches the app shell. It does not provide server-side availability or cross-device sync.
- Clearing site data, storage eviction, private browsing restrictions, or losing a device can remove records.
- Backups and CSV exports are not encrypted by the app.
