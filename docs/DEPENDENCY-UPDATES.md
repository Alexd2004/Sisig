# Dependency Updates and Expo SDK / Store Toolchain Policy

**Plan ID:** DEVOPS-08 | **Owner:** DEV-C (currently @Alexd2004) | **Added in DEVOPS-08.** Facts below were checked against the official sources on 2026-12-12.

This doc covers three things:

1. How routine dependency updates reach `main` (Renovate, configured in [`renovate.json`](../renovate.json)).
2. How security alerts are triaged (Dependabot alerts, weekly).
3. When and how the Expo SDK is upgraded, and the Apple and Google store deadlines that drive it.

## Current status (2026-12-12): the app cannot ship to either store on Expo SDK 51

The app is on Expo SDK 51 (installed `expo` 51.0.39, React Native 0.74). SDK 51 builds need Xcode 15 and target Android API 34. Both stores now require newer toolchains:

- **Google Play:** since 2026-08-31, new apps and app updates must target API 36 (Android 16).
- **Apple App Store:** since 2026-04-28, uploads must be built with Xcode 26 and the iOS 26 SDK.

So no build of the current app can be submitted to either store. Expo's own support table lists SDK 56, 57 and 58 (the latest) with `targetSdkVersion` 36 and Xcode 26.4+. Upgrading is **not** part of DEVOPS-08: open the SDK-upgrade ticket(s) now, following [Expo SDK upgrade policy](#expo-sdk-upgrade-policy), and finish them before the first store submission.

## Tool choice: Renovate for updates, Dependabot for alerts

| Need | Renovate | Dependabot |
|---|---|---|
| Keep the Expo-managed packages out of routine updates entirely | Yes: one `packageRules` entry with `enabled: false`, guarded by a Jest test | Yes, with `ignore` entries, but Dependabot security updates are a separate repo setting that opens single-package PRs |
| Weekly grouped PRs across a pnpm workspace | Yes (`groupName`, `schedule`) | Yes (`groups`) |
| Automerge only when CI is green, **without branch protection** | Yes: Renovate merges the PR itself after checking that every status check passed | No: needs GitHub auto-merge, which merges at once when no checks are required |
| Update the Supabase CLI version pinned in `ci.yml` | Yes (regex custom manager) | No |
| Setup | Install the Mend Renovate GitHub App (free) | Built into GitHub |

Renovate is the update tool because it is the only one that meets the automerge rule safely today: `main` has no branch protection (see [DEVOPS-02-CI.md](./DEVOPS-02-CI.md#required-status-checks-manual-github-setting)). Dependabot stays on for **alerts only**, as the security signal. Dependabot security update PRs stay off and there is no `.github/dependabot.yml`, so nothing else opens version-bump PRs.

## How Renovate is set up

Renovate runs **before 6am UTC every Monday** (no `timezone` is set, so the schedule is UTC), opens at most 6 PRs at a time, and waits 3 days after a release before proposing it (`minimumReleaseAge`). Commits use Conventional Commits (`chore(deps): ...`, `fix(deps): ...`). Its **Dependency Dashboard** issue lists every pending, waiting and disabled update.

Rules are applied in order, and a later rule overrides an earlier one:

| Group (PR) | What it covers | Merge |
|---|---|---|
| `non-major dependencies` | Minor and patch updates of everything not listed below | A person reviews and squash merges |
| `dev dependencies patch` | Patch updates of `devDependencies` | **Automerged by Renovate, only when every CI check is green** |
| Major updates (one PR per package or monorepo) | Every major update | PR opens only after someone ticks it on the Dependency Dashboard |
| `GitHub Actions` | `uses:` lines in `.github/workflows/` | A person merges. Actions are pinned to major tags (`@v4`), so every update is a major; this group skips the dashboard approval. The `node-version` and pnpm `version` inputs are not in this group: their majors need dashboard approval like any other major |
| `Supabase CLI` | Root `supabase` devDependency and the `npm install -g supabase@x.y.z` pin in the workflows | A person merges (never automerged: the `types-drift` job depends on the CLI version) |
| `Tamagui` | `@tamagui/**` (pinned to one exact version) | A person merges |
| `Expo SDK` and `Expo SDK (mobile TypeScript)` | See [The Expo-managed set](#the-expo-managed-set) | **Disabled.** Renovate opens no PR for these, vulnerability fixes included |

### Why automerge only merges on green CI

`renovate.json` sets `platformAutomerge: false`, so Renovate does not use GitHub's auto-merge (which, with no required checks, would merge straight away). Renovate merges the PR itself on a later run, and only when every check that has reported on the PR's head commit is green. Today that is the five CI checks (`lint-and-test`, `database`, `types-drift`, `secrets`, `deno-tests`; neither workflow has a path filter, so all five run on every PR) plus Renovate's own `renovate/stability-days` check. A failing or pending check leaves the PR open for a person. Renovate does not automerge a commit with no checks at all (that would need `ignoreTests: true`, which is not set). If `main` moves on, Renovate rebases the branch and waits for CI again.

Renovate does not know which checks *should* exist. If a workflow failed to start (broken YAML, an Actions outage), Renovate would merge on the checks that did report. Branch protection with the five required checks (DEVOPS-03) closes this gap.

A person can still merge a red Renovate PR by hand, because branch protection is not configured. Configuring it (DEVOPS-03) turns this team rule into an enforced one.

**Residual risk.** Automerged dev-dependency patches (ESLint, Jest, Turborepo, type packages) run in CI and on developer machines without a human reading the diff. The 3-day `minimumReleaseAge` is the mitigation: it gives the registry and the community time to find and pull a compromised release before Renovate proposes it. Majors, runtime dependencies and the Supabase CLI are never automerged.

### Renovate PR titles and the Jira-key rule

Renovate PRs are titled `chore(deps): ...` or `fix(deps): ...`. They are the one allowed exception to the rule that every PR title carries a Jira key (see [CONTRIBUTING.md](../CONTRIBUTING.md#dependency-updates)).

## The Expo-managed set

The Expo SDK decides the version of `expo`, every `expo-*` and `@expo/*` package, `react`, `react-dom`, `react-native`, and the native modules listed in `expo/bundledNativeModules.json` (for example `react-native-screens`, `react-native-gesture-handler`, `@react-native-async-storage/async-storage`, `@sentry/react-native`, `lottie-react-native`). The tooling tied to the SDK (`jest-expo`, `babel-preset-expo`, `eslint-config-expo`, `expo-doctor`, `@types/react`, `@types/react-native`, `react-test-renderer`) belongs to the same set, and so does `typescript` in `apps/mobile` only (`expo install --check` expects SDK 51's `~5.3.3`; the other workspaces keep getting TypeScript updates). If a TypeScript update PR for the other workspaces ever moves the mobile app's resolved version in `pnpm-lock.yaml`, CI's `expo install --check` fails it; drop the mobile change from that PR.

These packages are **only** changed by `expo install --fix` inside an SDK-upgrade ticket, never one at a time:

- Renovate cannot run `expo install --fix`, so any Renovate PR would bump a single package past what the SDK supports. The last rule in `renovate.json` disables Renovate for the whole set.
- CI's `expo install --check` step fails if any of them drifts from what the installed SDK expects.
- `apps/mobile/src/renovate-expo-rule.test.ts` (runs in `pnpm test`) fails if a workspace depends on a package from `expo/bundledNativeModules.json` that the rule does not cover, if the rule disables a workspace package Expo does not manage (the `react-native-*` glob is broad), or if the rule is no longer the last one. When you add a new native module, extend the rule's `matchPackageNames` if the test asks for it.

Never hand-edit the version of a package in this set. To pick up a patch release within the current SDK, run `pnpm -F @sisig/mobile exec expo install --fix` on a ticket branch and commit the `package.json` and `pnpm-lock.yaml` changes it makes.

## Security alerts and weekly triage

**Owner:** the DEV-C role (owns `.github/` in CODEOWNERS), currently **@Alexd2004**. Change the name here when the role moves.

**When:** every Monday, after the Renovate run.

1. Open **Security > Dependabot alerts** and the Dependency Dashboard issue.
2. For each open alert, decide and record:

   | Severity | Action by |
   |---|---|
   | Critical, high | Fixed or mitigated within 7 days |
   | Medium | Fixed by the next weekly triage |
   | Low | Fixed at the next routine update or SDK upgrade |

3. Fix routes:
   - **Ordinary package:** Renovate opens a fix PR straight away (vulnerability PRs ignore the weekly schedule and are labelled `security`). They are never automerged; review and merge them.
   - **Package in the Expo-managed set:** Renovate opens no PR for these, not even for a vulnerability (the disabled rule also covers vulnerability fixes). Fix with `expo install --fix` if a patched version exists inside the current SDK, otherwise bring the SDK upgrade forward.
   - **Transitive dependency with no fix in range:** add a `pnpm.overrides` entry in the root `package.json` in a ticket PR, or dismiss the alert with a written reason (not used in shipped code, dev-only, no fix released).
4. Every dismissed alert carries a reason in GitHub.

## Expo SDK upgrade policy

Expo releases a new SDK three times a year ([docs.expo.dev/versions/latest](https://docs.expo.dev/versions/latest/)).

- **Cadence:** adopt a new SDK within about 1 to 2 months of its release.
- **Freeze:** never start or merge an SDK upgrade in the 3 weeks before a planned store submission.
- **One ticket per upgrade.** Each SDK upgrade is its own Jira ticket and PR. Move one SDK version at a time; catching up from SDK 51 means a series of tickets.
- **Each upgrade ticket includes:**
  1. `pnpm -F @sisig/mobile exec expo install expo@^<N>.0.0 --fix`, then follow that SDK's changelog and upgrade notes.
  2. `pnpm -F @sisig/mobile run doctor` (expo-doctor) and the full CI run, including `expo install --check`.
  3. A preview build on both Android and iOS, installed on a device or emulator/simulator. There is no `eas.json` yet (EAS builds belong to DEVOPS-04), so until it exists the preview build is a local development build (`expo run:android`, `expo run:ios`). The iOS build needs a Mac with the Xcode version the target SDK requires (Xcode 26.4+ for SDK 56 to 58); the team has no such Mac yet (see README Known Issues), so until one exists or EAS builds land, record the iOS build as blocked in the ticket instead of skipping it silently.
  4. A smoke test: launch, sign in and out, tab navigation, menu list, the PLAT-06 forced-update gate, and one Sentry test event.
  5. Updating the version references in `README.md`, `docs/ARCHITECTURE.md`, `apps/mobile/README.md` and this doc.
- **Store deadline check:** before planning a submission, compare the SDK's `targetSdkVersion` and Xcode version (Expo's support table) with the calendar below.

## Store toolchain calendar

Known deadlines from the official sources. Apple updates its requirement every spring, and Google Play raises the target API level every August.

| Effective date | Store | Requirement | Source |
|---|---|---|---|
| 2024-04-29 | Apple | Uploads must be built with Xcode 15 for iOS 17 | [Apple: Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) |
| 2025-08-31 | Google Play | New apps and app updates must target Android 15 (API 35) | [Play Console Help: Target API level requirements](https://support.google.com/googleplay/android-developer/answer/11926878) |
| 2026-04-28 | Apple | Uploads must be built with Xcode 26 or later using an SDK for iOS 26 | [Apple: Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) |
| 2026-08-31 (extension available to 2026-11-01) | Google Play | New apps and app updates must target Android 16 (API 36). Existing apps must target API 35+ to stay available to new users on devices running newer Android versions | [Android Developers: Meet Google Play's target API level requirement](https://developer.android.com/google/play/requirements/target-sdk), [Play Console Help](https://support.google.com/googleplay/android-developer/answer/11926878) |
| 2026-09-09 | Apple | iOS and iPadOS apps uploaded must target (deployment target) iOS 13 or later | [Apple: Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) |
| Spring 2027 (**projected**, not announced) | Apple | By the yearly pattern, the Xcode released at WWDC 2026 becomes the minimum | Pattern only: confirm on Apple's page when announced |
| 2027-08-31 (**projected**, not announced) | Google Play | By the yearly pattern, the target API level rises again | Pattern only: confirm on Google's page when announced |

### Expo SDK versus store toolchain

| Expo SDK | React Native | Android target API | Xcode | Store-compliant today? | Source |
|---|---|---|---|---|---|
| 51 (released 2024-05-07; **current**) | 0.74 | 34 | 15 (15.3 recommended) | No (needs API 36 and Xcode 26) | [SDK 51 release notes](https://expo.dev/changelog/2024-05-07-sdk-51) |
| 56, 57, 58 (58 is the latest) | 0.85, 0.86, 0.88 | 36 | 26.4+ | Yes, against the deadlines above | [Expo SDK support table](https://docs.expo.dev/versions/latest/) |

Expo's table lists only SDK 56 to 58. Check each intermediate SDK's own release notes when planning the upgrade series.

## Yearly review

The owner re-checks both official pages and updates the calendar:

- **Each spring,** when Apple announces the next Xcode minimum.
- **Each summer,** before Google Play's August deadline (and whether an extension is offered).
- **On each Expo SDK release,** add it to the SDK table above.

## Manual setup (repository admin)

These are GitHub settings, not files in the repo:

1. **Merge this doc's PR first,** then install the [Mend Renovate app](https://github.com/apps/renovate) on `Alexd2004/Sisig` only. Because `renovate.json` is already on `main`, Renovate skips its onboarding PR and creates the Dependency Dashboard issue on its first run. Issues must be enabled on the repo.
2. **Settings > Code security:** keep **Dependency graph** on and turn on **Dependabot alerts**. Leave **Dependabot security updates** off (they would open single-package PRs for the Expo-managed set).
3. **Notifications:** the triage owner watches the repo with **Custom > Security alerts**.
4. Leave **Allow auto-merge** unchanged; Renovate does not use it.
5. Recommended (DEVOPS-03): branch protection on `main` requiring the five CI checks, which makes the automerge rule enforced.
6. After the first Monday run, check the Dependency Dashboard: no Expo-managed package is listed, the Supabase CLI group includes `.github/workflows/ci.yml`, and majors are waiting for approval.
