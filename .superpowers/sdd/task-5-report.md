# Task 5 Report

## Summary

Implemented portability previews and CSV coverage.

- Added `src/portability.ts` with typed JSON import previews and imported-wins merge behavior.
- Added 5 MB JSON candidate size validation, corrupt/wrong-format handling, replacement counts, and missing-relationship/currency checks.
- Added JSON and CSV preview/confirmation flow in Settings imports.
- Added charging-session and maintenance-record CSV serializers and parsers.
- Added TDD coverage for replacement merges, corrupt/wrong-version/oversized backups, missing relationships, charging/maintenance CSV, and quote safety.

## Verification

- `npm.cmd test -- --run tests/core.test.ts`: passed, 29 tests.
- `npm.cmd test`: passed, 52 tests across 4 suites.
- `npm.cmd run build`: passed; TypeScript and Vite production build completed.

## Commit

The implementation and report are staged and committed on completion of Task 5.

## Self-review

- Preview operations do not mutate or write local state.
- Imports are committed only after parsing, preview validation, optional replacement confirmation, and `saveDatabase` validation.
- Duplicate IDs are replaced with imported records across every data category.
- Imported currency is rejected when existing amounts could mix currencies; an empty database may restore the backup's currency.
- CSV imports verify relationships and compatible charging vehicles before the snapshot write.

## Fix Dispatch Evidence

- Fixed JSON preview and merge validation to require the imported backup currency to match the configured database currency unconditionally, including when the database contains no amount records. Merges now retain the database currency and cannot adopt an imported currency.
- Added an application-level regression test confirming a mismatched-currency backup is rejected without saving when the database has no amounts.
- Added a CSV vehicle-import regression test confirming imports preserve the configured database currency.
- Added a real fill-up CSV round-trip test using one field with a comma, newline, formula-prefix text, and embedded double quotes; the encoded output is checked for formula escaping and quote escaping before parser round-trip verification.
- TDD red evidence: `npm.cmd test -- --run tests/core.test.ts tests/main.test.ts` failed as expected before the fix: the empty-database preview accepted CAD for a PHP database, and the import path persisted CAD.
- Focused verification: `npm.cmd test -- --run tests/core.test.ts tests/main.test.ts` passed (35 tests across 2 files).
- Full verification: `npm.cmd test` passed (55 tests across 4 files); `npm.cmd run build` passed (TypeScript check and Vite production build).
