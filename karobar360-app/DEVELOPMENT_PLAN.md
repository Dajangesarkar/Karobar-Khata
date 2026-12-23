# Karobar Khata development plan

## Current baseline

The repository is an early self-hosted Flask SaaS starter with authentication, tenant-scoped inventory, customer/supplier directories, credit, cash transactions, itemized sales/purchases, an invoice PDF, and an optional AI advisor. This does not make it a complete or production-ready hosted service. No made-up financial forecasts, credit scores, or loan qualifications are shown.

## Staged delivery

1. **Secure, testable foundation (implemented)**
   - Require a strong application secret; default to debug off and loopback-only binding.
   - Set safer session-cookie defaults, CSRF protection, stronger password minimum, and isolated test databases.
   - Add integration tests for sign-in, tenant isolation, authorization, migrations, and invalid financial inputs.
   - Keep the contributor plan and setup instructions accurate.
2. **Business operations (core workflows implemented)**
   - Add tenant-scoped customer/supplier directories and owner/admin mutation guard.
   - Record itemized sales/purchases, update stock and cash/receivable/payable balances, and generate itemized sale PDFs.
   - Store new sale and purchase totals as integer paisa; store legacy NPR prices, balances, and transactions as decimal values rounded to two places.
   - Keep cash and receivable/payable arithmetic in `Decimal` and validate submitted amounts to two decimal places.
   - Complete purchase settlement and credit sale collection workflows.
   - Still needed: complete membership/invitation lifecycle, returns, and inventory adjustment UI.
3. **Nepal-ready experience (partial)**
   - Add Nepali and English UI translations with a persistent language selector.
   - Format amounts as NPR with English/Nepali locale settings.
   - Still needed: complete translations for every dashboard, assistant, and error string; Nepal-specific date/calendar support; visual and accessibility review.
4. **Documents and reporting (partial)**
   - Remove fabricated health/loan metrics and the synthetic forecast chart.
   - Generate tenant-checked itemized sale PDFs.
   - Still needed: robust analytics/reporting, configurable taxes, invoice localization, and further UI/error-state coverage.
5. **Production operations (in progress)**
   - Add a baseline migration that initializes fresh databases and upgrades existing prototype data without deleting it, plus a migration that converts legacy Float money columns to two-decimal Numeric values.
   - Still needed: verified migrations on real production backups and PostgreSQL, deployment secrets/backups, monitoring, and formal security/accounting review.
   - Run the complete automated suite and documented production build before release.

## Acceptance principles

- Every business record belongs to a tenant and every read/write enforces tenant membership.
- Money is stored and calculated without binary floating-point rounding.
- No fabricated metrics, demo records, or success-shaped placeholder features.
- Schema changes are migrated and existing data is preserved or safely transformed.
- A stage is complete only after its focused tests pass and its setup/documentation is updated.

## Known release blockers

- Nepali localization currently covers common UI strings; it is not yet complete.
- Existing financial columns use floating-point values; new document totals use paisa, but converting legacy values needs a separate verified migration.
- Staff membership/invitations are not implemented; current owner/admin authorization is an access guard rather than a complete team-management system.
- Dashboard revenue is based on recorded cash transactions; this is not accrual accounting or verified profit. Forecasts and invented loan opportunities were removed.
- The repository contains a tracked SQLite database. Confirm it contains no real or personal data before publishing or reusing it; do not copy it into new deployments.
- Deployment must use a production WSGI server, HTTPS, secure cookies, a production database, backups, and monitoring; the built-in development server is not suitable.
