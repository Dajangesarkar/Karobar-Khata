# Karobar Khata development plan

## Current baseline

The repository is a Flask and SQLite prototype with account login, one shop per account, inventory, customer credit, bills, cash transactions, and an optional Groq-powered advisor. It is not yet a complete or production-ready SaaS. Business health, loan opportunities, cash-flow forecast visuals, and several dashboard insights are static; do not treat them as measured financial advice.

## Staged delivery

1. **Secure, testable foundation (in progress)**
   - Require a strong application secret; default to debug off and loopback-only binding.
   - Set safer session-cookie defaults and support isolated test databases.
   - Add integration tests for sign-in, tenant isolation, and invalid financial inputs.
   - Keep the contributor plan and setup instructions accurate.
2. **Business operations**
   - Define tenant-scoped users, roles, suppliers, customers, products, and auditable stock/ledger movements.
   - Implement sales, purchases, returns, expense/income workflows, and balance reconciliation.
   - Use decimal-safe NPR amounts, database migrations, and transaction boundaries.
   - Test permissions, tenant isolation, accounting invariants, and migration of existing user data.
3. **Nepal-ready experience**
   - Add Nepali and English UI translations with a persistent language selector.
   - Format NPR amounts, dates, and numbers for Nepal; retain English as a supported option.
   - Verify responsive screens and accessible forms in both languages.
4. **Documents and reporting**
   - Build truthful transaction-based dashboard analytics and reports.
   - Generate printable, localized invoices/PDFs from saved sales; verify totals and tenant ownership.
   - Replace every placeholder action and clearly identify estimates and external program information.
5. **Production operations**
   - Add deployment configuration, PostgreSQL support, migration/back-up procedures, observability, and security review.
   - Run the complete automated suite and documented production build before release.

## Acceptance principles

- Every business record belongs to a tenant and every read/write enforces tenant membership.
- Money is stored and calculated without binary floating-point rounding.
- No fabricated metrics, demo records, or success-shaped placeholder features.
- Schema changes are migrated and existing data is preserved or safely transformed.
- A stage is complete only after its focused tests pass and its setup/documentation is updated.

## Known release blockers

- No Nepali localization, suppliers, purchase/sales records, role system, invoices/PDFs, migrations, or CI yet.
- Existing financial columns use floating-point values; replacing them requires a tested migration.
- Dashboard forecasts, health scores, eligibility, and funding opportunities are hard-coded or static.
- The repository contains a tracked SQLite database. Confirm it contains no real or personal data before publishing or reusing it; do not copy it into new deployments.
- Deployment must use a production WSGI server, HTTPS, secure cookies, and a production database; the built-in development server is not suitable.
