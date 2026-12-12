# Sisig Documentation

This is the index of the developer docs for the Sisig Eh! rewards app monorepo. Start with [LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md) if you are setting up a Mac for the first time, then read [CONTRIBUTING.md](../CONTRIBUTING.md) before your first pull request.

## All Docs

| Doc | What it covers | Who it's for |
|---|---|---|
| [README.md](../README.md) | Repo front page: what is in the repo, quick start, repo map, key commands, known issues | Everyone |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Branch names, commit messages, the PR process, required checks, database changes, data layer rules, releases | Everyone who opens a pull request |
| [docs/LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md) | Mac setup from a clean clone: JDK 17, Android SDK, emulator, dev client, hosted Supabase; the daily routine; troubleshooting | New developers; anyone running the app |
| [docs/ARCHITECTURE.md](./ARCHITECTURE.md) | System design: database, navigation, theme and data layer, and the decisions behind them | Developers changing how parts fit together; reviewers |
| [docs/HAPTICS.md](./HAPTICS.md) | Haptic conventions: which interaction plays which feedback, the `useHaptics().play()` wrapper, OS settings and the Android gap (added in UXQ-08) | Mobile developers adding interactions |
| [docs/SUPABASE.md](./SUPABASE.md) | The hosted Supabase dev project: CLI login and link, applying migrations with `supabase db push`, destructive migrations | Anyone who changes the database or applies migrations |
| [docs/PROCESS.md](./PROCESS.md) | Team roles, Definition of Ready, Definition of Done, the change-request process and scope baseline (added in PM-03) | Everyone; the sprint facilitator |
| [docs/CHANGE-REQUEST-TEMPLATE.md](./CHANGE-REQUEST-TEMPLATE.md) | The form for a client change request: request, impact estimate, written approval (added in PM-03) | The sprint facilitator; the client approver |
| [docs/adr/README.md](./adr/README.md) | Architecture decision records: how to write one, the ADR index and the client decision log (added in PM-03) | Anyone making or looking up a significant decision |
| [docs/QA.md](./QA.md) | Bug severity S1 to S4, priority and SLA, triage cadence, bug report fields, the device and OS test matrix (added in QA-04) | Everyone who reports, triages or fixes bugs; testers |
| [docs/runbooks/remote-config.md](./runbooks/remote-config.md) | Runbook: switch off ordering or receipt scanning, force or recommend an app update, show an announcement, with the SQL for each | Whoever handles a POS outage, a critical bug or a release |
| [docs/BRAND-ASSETS.md](./BRAND-ASSETS.md) | Logo source files and committed derivatives, icon and splash choices, brand colour tokens, open licence items (added in DSGN-07; not yet in the PDF handbook) | Anyone changing icons, splash, logos or brand colours |
| [docs/TESTING.md](./TESTING.md) | Test strategy: the test pyramid, what goes where, how to run each layer, coverage expectations, flaky tests, what runs per PR, nightly and before release (added in QA-01) | Everyone who writes or reviews tests |
| [docs/DEVOPS-02-CI.md](./DEVOPS-02-CI.md) | The GitHub Actions workflows: triggers, jobs, steps, caches, branch protection, CI failures | Anyone whose PR fails CI; repo admins |
| [docs/DEPENDENCY-UPDATES.md](./DEPENDENCY-UPDATES.md) | Renovate update groups and automerge, weekly Dependabot alert triage, the Expo SDK upgrade policy and the Apple/Google store deadline calendar (added in DEVOPS-08) | Anyone merging dependency PRs or planning an SDK upgrade or store submission |
| [docs/licences.md](./licences.md) | Source and licence of every icon set, icon and illustration in the apps (added in THEME-05) | Anyone adding icons, illustrations or images; release and legal review |
| [supabase/README.md](../supabase/README.md) | The local Supabase stack: `db:*` commands, folder layout, schema, migrations, generated types, tests, Edge Functions | Developers working on the database |
| [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md) | Rules for migrations, naming, schemas, policies, `SECURITY DEFINER` functions, Edge Functions and database tests | Database authors and reviewers |
| [apps/mobile/README.md](../apps/mobile/README.md) | The Expo mobile app: folder structure, routing, scripts, tests | Mobile developers |
| [packages/i18n/README.md](../packages/i18n/README.md) | The `@sisig/i18n` package (added in PLAT-09): translations, formatters, pseudo-locale, Hermes Intl caveats, how to add a language | Everyone writing user-facing text |
| [packages/claude/README.md](../packages/claude/README.md) | The `@sisig/claude` package: setup, API reference, usage | Developers using the Claude integration |
| [CLAUDE_SKILLS.md](../CLAUDE_SKILLS.md) | The Claude-powered features in the app and packages | Developers working on AI features |

## PDF Versions

PDF copies of the docs live in [docs/pdf/](./pdf/):

| File | Contents |
|---|---|
| `Sisig-Developer-Handbook.pdf` | All of the guides above in one file, with a table of contents |
| `SUPABASE.pdf` | docs/SUPABASE.md |
| `ARCHITECTURE.pdf` | docs/ARCHITECTURE.md |
| `LOCAL-DEVELOPMENT.pdf` | docs/LOCAL-DEVELOPMENT.md |
| `DEVOPS-02-CI.pdf` | docs/DEVOPS-02-CI.md |
| `CONTRIBUTING.pdf` | CONTRIBUTING.md |

The Markdown files are the source of truth. The PDFs are generated from them by `scripts/docs-pdf.mjs`:

```bash
pnpm docs:pdf
```

The script needs Google Chrome (or Chromium) installed and network access, because it loads the Markdown and Mermaid renderers from jsDelivr. Set `CHROME_PATH` if your browser is not in a standard location. To check that every diagram renders without writing any PDFs:

```bash
pnpm docs:pdf --check
```

When a PR changes a doc, regenerate the PDFs in the same PR so they never drift from the Markdown.

## Keeping Docs Current

Pull requests are squash merged. The squash commit on `main` keeps the PR title (or the commit title, for a single-commit PR) and the messages of the PR's commits. The PR description is not kept. Anything decided in a PR description or review thread is lost from the history unless someone writes it down.

So write rules and decisions into these docs, in the same PR that makes them:

- A new rule or convention goes into the doc that owns the topic (see the table above).
- A decision with a reason ("we drop the legacy tables instead of migrating them") goes into the doc or into the migration or code comment next to the change.
- A doc that no longer matches the code is a bug. Fix it in the PR that changes the code.
