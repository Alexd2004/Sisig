# Testing Strategy

Added in QA-01. This doc says which tests exist at each layer, where they live, how to run them, what coverage we expect, and what runs on each pull request, each night and before a release.

Related docs:

- [DEVOPS-02-CI.md](./DEVOPS-02-CI.md): the CI workflows, job by job.
- [QA.md](./QA.md) (QA-04): bug severity, triage and the device/OS test matrix. This doc does not repeat them.
- [PROCESS.md](./PROCESS.md#definition-of-done) (PM-03): the Definition of Done. Its "Unit/RLS tests added" item links here.
- [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md#database-tests): how to write pgTAP and Edge Function tests.

## The Test Pyramid

Most tests are fast unit and database tests that run on every PR. A few slow end-to-end flows cover the critical paths through the real app and run nightly.

```mermaid
flowchart TB
  E2E["E2E (nightly)<br/>Maestro: mobile, Android + iOS<br/>Playwright: admin web"]
  INT["Integration (every PR)<br/>pgTAP: schema, RLS, RPCs<br/>Concurrency: parallel point postings<br/>Deno: Edge Functions against local Supabase"]
  UNIT["Unit (every PR)<br/>Jest + RNTL: mobile, ui<br/>Jest: api, claude, i18n<br/>Deno: Edge Function handlers<br/>Vitest: admin (from ADM-01)"]
  E2E --- INT --- UNIT
```

| Layer | Tool | Where the tests live | Run locally | In CI |
|---|---|---|---|---|
| Unit: mobile app | Jest (`jest-expo`) + React Native Testing Library | `apps/mobile/src/**/*.test.ts(x)` | `pnpm test` | `lint-and-test`, every PR |
| Unit: UI kit | Jest (`jest-expo`) + React Native Testing Library | `packages/ui/src/**/*.test.tsx` | `pnpm test` | `lint-and-test`, every PR |
| Unit: data layer | Jest (`ts-jest`) | `packages/api/src/**/*.test.ts` | `pnpm test` | `lint-and-test`, every PR |
| Unit: Claude package | Jest (`ts-jest`) | `packages/claude/src/**/*.test.ts` | `pnpm test` | `lint-and-test`, every PR |
| Unit: i18n | Jest (`ts-jest`) | `packages/i18n/src/**/*.test.ts` (formatting, locale catalogues, plurals, pseudo-locale) | `pnpm test` | `lint-and-test`, every PR |
| Unit: admin web | Vitest + Testing Library | `apps/admin/src` | `pnpm test` | Not yet: the admin app is scaffolded in ADM-01, which sets up Vitest |
| Database | pgTAP (`supabase test db`) | `supabase/tests/database/NN_<topic>.sql` | `pnpm db:test` | `database`, every PR |
| Database: concurrency | `psql` script (LOY-01) | `supabase/tests/concurrency/` | `pnpm db:test:concurrency` | `database`, every PR |
| Edge Functions: unit | `deno test`, dependencies injected | `supabase/functions/**/*_test.ts` | see [Edge Functions](#edge-functions) | `deno-tests`, every PR |
| Edge Functions: integration | `deno test` against local Supabase | `supabase/functions/**/integration_test.ts` | see [Edge Functions](#edge-functions) | `database`, every PR |
| E2E: mobile | Maestro | `apps/mobile/.maestro/*.yaml` | see [Maestro](#maestro-mobile-e2e) | `e2e.yml`, nightly on the Android emulator; the iOS simulator job is advisory and off by default (see [Known Gaps](#known-gaps)) |
| E2E: admin web | Playwright | `apps/admin/e2e/*.spec.ts` | `pnpm -F @sisig/admin test:e2e` | `e2e.yml`, nightly |
| POS | Sandbox contract tests | Decided in QA-08 | | Planned in QA-08 |

`packages/config` holds shared configuration only and has no tests.

### What goes where

- **A pure function, hook or component:** a Jest test next to the file, in the package that owns it. Keep test files out of `apps/mobile/app/`: Expo Router turns every file there into a route. App screens are tested from `apps/mobile/src` (for example `src/navigation/root-layout.test.tsx`).
- **Anything the database enforces** (a constraint, a policy, a grant, a trigger, an RPC, a calculation in SQL): a pgTAP test. The database is the source of truth for points and redemptions, so their rules are tested there, not only in TypeScript.
- **An Edge Function:** unit tests call `handler(req, deps)` with fake dependencies (no network). Add an integration test when the function depends on real Supabase behaviour (Auth, the access-token hook, RLS, an RPC).
- **A user journey across screens:** a Maestro flow. Only the critical paths get one (see [Coverage expectations](#coverage-expectations)). Everything else stays in the cheaper layers.
- **An admin page journey:** a Playwright test, once the admin app exists.

## How to Run Each Layer

### Unit tests (Jest)

```bash
pnpm test                                  # every workspace, through Turborepo
pnpm -F @sisig/mobile test                 # one workspace
pnpm -F @sisig/api test -- src/errors      # one file or pattern
pnpm -F @sisig/ui test -- --coverage       # coverage report in packages/ui/coverage/
```

`pnpm test` builds the `@sisig/*` packages first (Turborepo's `^build` dependency). Turborepo caches results, so an unchanged workspace replays its last result; add `--force` to rerun everything.

### Database tests (pgTAP)

Needs Docker and the local Supabase stack (see [supabase/README.md](../supabase/README.md)):

```bash
pnpm db:start     # once; applies migrations and seed.sql
pnpm db:reset     # after pulling or adding migrations
pnpm db:test      # supabase test db: every file in supabase/tests/database
pnpm db:test:concurrency   # LOY-01: parallel postings keep balances consistent
pnpm db:lint
```

### Edge Functions

Unit tests need only Deno 2:

```bash
deno test --allow-all --no-config supabase/functions
deno fmt --check --no-config supabase/functions
deno lint --no-config supabase/functions
```

The integration tests are skipped (reported as `ignored`) unless `SISIG_SUPABASE_INTEGRATION=1` is set. To run them against your local stack:

```bash
eval "$(supabase status -o env \
  --override-name api.url=SUPABASE_URL \
  --override-name auth.anon_key=SUPABASE_ANON_KEY \
  --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY)"
export SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY
SISIG_SUPABASE_INTEGRATION=1 deno test --allow-net --allow-env --no-config 'supabase/functions/**/integration_test.ts'
```

They refuse to run against anything but `127.0.0.1` or `localhost`, because they create users with the service-role key. They need a stack started from this repo's `supabase/config.toml`: the whoami test expects the `app_role` claim from the access-token hook, so a stack started with another config fails it.

### Maestro (mobile E2E)

The flows run against a **release** build, which embeds the JavaScript bundle, so no Metro server is needed. Locally, with the Android emulator from [LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md):

1. Install the Maestro CLI (see the Maestro docs; it needs Java 17, which the Android setup already installs).
2. Build and install a release build: `pnpm -F @sisig/mobile exec expo run:android --variant release`. This regenerates `apps/mobile/android/` and adds scripts to `apps/mobile/package.json`; do not commit either.
3. Run the flows: `maestro test apps/mobile/.maestro`.

The release build reads `apps/mobile/.env.local`, so it talks to whatever backend that file names. CI instead points the app at a URL that refuses connections, so the sample flow only checks UI that renders without data. iOS needs a Mac with full Xcode; until the team has one, iOS runs only in CI.

Write flows against `testID`s (`id:` in Maestro) and accessibility labels (the tab bar's `Home tab`, `More tab` and so on), not against visible copy, which changes with translations (PLAT-09). The screens with a `testID` today are `home-screen` and `more-screen`.

### Playwright (admin web E2E)

```bash
pnpm -F @sisig/admin exec playwright install chromium   # once, downloads the browser
pnpm -F @sisig/admin test:e2e
```

Playwright needs Node 20 or later. `pnpm test` never runs it. Today the only spec (`apps/admin/e2e/smoke.spec.ts`) is a harness check that renders a static page: it proves Playwright and the nightly job work, not the admin app. ADM-01 replaces it with tests against the real app and turns on the `webServer` block in `apps/admin/playwright.config.ts`.

## Coverage Expectations

We set rules, not a percentage. A line-coverage number is easy to game and says nothing about whether the risky rules are tested.

- **Points, loyalty and redemptions:** every rule has a test, and the maths gets exhaustive cases: zero, one, the exact threshold, one below and one above it, the largest allowed value, rounding, reversals, caps and limits, per-version settings, and concurrent or repeated (idempotent) requests. These live in pgTAP, next to the SQL that enforces them (today `05`, `08` to `11`, `13_post_points` and `14_points_summary_history` in `supabase/tests/database/`, plus the concurrency test in `supabase/tests/concurrency/`). A TypeScript copy of a rule (a zod schema, a display helper) also gets a Jest test, and a drift test where both must agree, as `DOMAIN_ERRORS` has.
- **Security:** every RLS policy, grant and storage bucket policy (as in `18_image_storage.sql`) is tested as `anon`, a member and staff where they apply ([supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md#database-tests)). Every Edge Function tests its auth failures (missing, malformed and rejected tokens) and its error envelope.
- **Bugs:** a fixed bug gets a test that fails without the fix, at the lowest layer that can reproduce it.
- **UI:** shared components in `packages/ui` and app logic in `apps/mobile/src` get Jest tests for behaviour and accessibility (labels, roles). Critical UI paths are automated in Maestro as their tickets land: guest browse, sign-up and sign-in, earning points, redeeming a reward, showing the member code. A ticket that builds one of these paths adds or extends its flow.
- **Edge Functions:** unit tests for every handler branch; an integration test when the function depends on Auth, RLS or an RPC.

Jest can print coverage (`-- --coverage`) when you want to find untested code, but no build fails on a coverage number.

## Environments

| Environment | Used for | Notes |
|---|---|---|
| Local Supabase (Docker) | pgTAP, Edge Function integration tests, local development | Fresh in CI on every run. Reset locally with `pnpm db:reset`. |
| Hosted dev project | Manual checks on a dev client build | Never run automated tests against it: they create and delete data. |
| Staging | Pre-release checks, Maestro on real devices | Not set up yet (DEVOPS-01). Until then, pre-release checks use the hosted dev project by hand. |

Automated tests never touch a hosted project. The Edge Function integration tests enforce this in code.

## Test Data

Shared test data (seeded members, stores, menu, offers, and how to reset them) is QA-03. Until it lands:

- pgTAP tests create their own rows inside the test transaction, which is rolled back, and use fixed UUIDs that no other file uses ([supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md#database-tests)). They may rely only on what `supabase/seed.sql` seeds (the placeholder store).
- Edge Function integration tests create a uniquely named user (`qa01-<uuid>@example.test`) and delete it afterwards.
- No test depends on data another test created, or on the order tests run in across files.
- No real personal data in fixtures, ever.

## Flaky Tests

A flaky test (one that passes and fails on the same code) is a bug.

1. Whoever sees it opens a Jira bug (severity per [QA.md](./QA.md#severity)) and tells the team.
2. Within one working day the test is fixed or quarantined. Quarantine means `it.skip` / `test.skip` / `ignore: true` with the Jira key in the reason, or moving a flow out of the nightly suite. Do not delete it.
3. The quarantine ticket is fixed, or the test is deliberately deleted, within the sprint.
4. **No retries in the required checks.** A required check that passes on the second try hides a real race. E2E jobs may retry once (Playwright's `retries` in CI); a test that only passes on retry is flaky and follows the steps above.

## What Runs When

| When | What runs | Blocks merge? |
|---|---|---|
| Every PR into `main`, and every push to `main` | `lint-and-test` (lint, typecheck, `pnpm test`, Expo checks, Android bundle), `database` (pgTAP, the points concurrency test, `db:lint`, Edge Function integration tests), `types-drift`, `secrets`, `deno-tests` (Edge Function unit tests, `fmt`, `lint`) | Yes, once branch protection requires them (see below) |
| A PR that changes the E2E tests or `e2e.yml` | The E2E workflow, so the change is checked before merge | No |
| Nightly (08:00 UTC) and on demand | `e2e.yml`: Maestro on the Android emulator (API 34), Playwright on Chromium; Maestro on the iOS simulator only when enabled (see [Known Gaps](#known-gaps)) | No; failures are triaged the next working day |
| Before a release | Everything above green on the release commit, plus the Maestro flows and a manual pass on the real devices in the [QA.md device matrix](./QA.md#device-and-os-test-matrix), against staging (or the hosted dev project until DEVOPS-01) | Release gate |

To run the E2E workflow on demand: Actions, **E2E**, **Run workflow**. GitHub emails a scheduled run's failure only to the person who last changed the `cron` line, so the sprint facilitator checks the Actions tab each morning.

### Required checks (owner action)

Failing unit, pgTAP or Deno tests block a merge only once `main`'s branch protection requires the checks that run them. That is a repository setting, and nobody has turned it on yet ([CONTRIBUTING.md](../CONTRIBUTING.md#branch-protection)). A repo admin needs to require at least:

| Check | Runs |
|---|---|
| `lint-and-test` | Jest in every workspace (`pnpm test`) |
| `database` | pgTAP (`pnpm db:test`), the points concurrency test and the Edge Function integration tests |
| `deno-tests` | Edge Function unit tests |

plus `types-drift` and `secrets`, as [DEVOPS-02-CI.md](./DEVOPS-02-CI.md#required-status-checks-manual-github-setting) describes. The E2E jobs stay optional: they are too slow for every PR.

## Known Gaps

- **Admin unit tests (Vitest):** set up with the admin app in ADM-01.
- **Admin E2E:** the Playwright spec is a harness check until ADM-01.
- **POS contract tests:** QA-08.
- **Shared test data:** QA-03.
- **E2E against a real backend:** the nightly flows run with no backend. A later ticket can start local Supabase in the Android job (the emulator reaches the host at `10.0.2.2`) so flows can sign in.
- **iOS simulator in CI:** the `maestro-ios` job exists but is advisory and off by default. GitHub's hosted macOS image pairs Xcode 16.0 to 16.2 with iOS 18.5+ simulator runtimes only, and those Xcodes can't run them, while React Native 0.74 (Expo SDK 51) doesn't build with Xcode 16.3 or later. Start it by hand (Actions, E2E, Run workflow, tick **ios**) or set the repository variable `E2E_IOS_ENABLED=true`. Turn it on for nightly with the Expo SDK upgrade (DEVOPS-08 policy) that allows a newer Xcode.
- **iOS locally:** the team's Mac has no full Xcode ([LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md#ios)), so iOS flows run only in CI.
