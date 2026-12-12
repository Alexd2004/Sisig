# QA: Bug Severity, Triage and Device Matrix

Added in QA-04. This doc defines how bugs are rated, reported and triaged, and which devices and OS versions the apps are tested on. The Definition of Done that relies on it ("no open S1/S2") is in [PROCESS.md](./PROCESS.md#definition-of-done).

## Severity

Severity describes the impact of a bug. The reporter suggests it; triage sets it.

| Severity | Meaning | Examples |
|---|---|---|
| **S1 blocker** | The app is unsafe or unusable for its core job, or would fail store review | Wrong points or redemption; data exposed across accounts; crash on launch; can't sign in or order; anything that would get the app rejected by a store |
| **S2 major** | A feature is broken, with or without a workaround | Any feature broken; admin can't publish |
| **S3 minor** | Something works incorrectly but the feature still does its job | |
| **S4 cosmetic** | Visual or wording problem only | |

When in doubt between two levels, pick the higher one; triage can lower it.

## Priority Mapping

Priority is the order in which bugs are fixed. It uses Jira's standard priorities and starts from the severity:

| Severity | Default Jira priority |
|---|---|
| S1 | Highest |
| S2 | High |
| S3 | Medium |
| S4 | Low |

Triage may raise or lower the priority (for example an S3 on the screen the client demos next week). Changing the priority does not change the severity. Write the reason in the Jira issue when you do.

## SLA per Phase

Response means the bug is triaged (severity and priority set) and assigned. Fix means a fix or an agreed workaround is merged (and, for a released app, shipped).

| Severity | Development sprints | Beta | Hypercare (after launch) |
|---|---|---|---|
| S1 | Response same day; fix within the sprint, ahead of other work | Response same day; fix within 2 business days | **Response and fix same day** |
| S2 | Response at the next triage; fix within the sprint or the next one | Response next business day; fix within 5 business days | Response same day; fix within 2 business days |
| S3 | Planned in a sprint like any backlog issue | Planned in a sprint | Fix within the next release |
| S4 | Backlog | Backlog | Backlog |

Only "S1 the same day during hypercare" comes from the ticket. **Every other cell is a team proposal** until the restaurant owner confirms it (record the confirmation in the [decision log](./adr/README.md#client-decision-log)).

No issue is done while it has an open S1 or S2 bug linked to it (Definition of Done).

## Triage

| Phase | Cadence |
|---|---|
| Development sprints | Twice a week |
| Beta | Daily |
| Hypercare | Daily |

The sprint facilitator (see [PROCESS.md](./PROCESS.md#team-and-roles)) runs triage. For each new bug:

1. Check the report is complete (see [Bug Reports](#bug-reports)). Ask the reporter for anything missing.
2. Reproduce it, or record that it could not be reproduced and on which devices.
3. Set the severity and priority.
4. Close duplicates with a link to the original.
5. Assign it, or put it in the backlog for sprint planning.

An S1 does not wait for the next triage: whoever finds it tells the team straight away, and the facilitator triages it that day.

## Bug Reports

Jira is the source of truth for bugs (the project is set up in PM-01). Every bug report has these fields:

| Field | What to write |
|---|---|
| Build | App version and build number, or the commit SHA for a dev build. For admin: the URL and commit. |
| Platform | iOS app, Android app, admin web, or backend (database or Edge Function). |
| Device and OS | For example "Pixel 8 emulator, Android 14 (API 34)" or "iPhone SE (3rd gen), iOS 17.5". Add the browser and version for admin. |
| Account role | Customer, staff, admin, owner, or signed out. |
| Environment | Local stack or hosted dev project (staging and production do not exist yet). |
| Steps to reproduce | Numbered steps from a known starting point. |
| Expected result | What should happen. |
| Actual result | What happens instead. |
| Screenshot or video | Attach one whenever the bug is visible on screen. Redact customer data first (see below). |
| Suggested severity (optional) | S1 to S4, using the table above. Triage sets the final severity. |

The same form exists on GitHub as [.github/ISSUE_TEMPLATE/bug_report.yml](../.github/ISSUE_TEMPLATE/bug_report.yml) for bugs found during development. A bug filed on GitHub is copied to Jira at triage, and the two link to each other.

**The GitHub repo is public.** Report security problems and anything that exposes data across accounts (an S1) in Jira only, never in a GitHub issue. Remove customer names, emails, phone numbers, points balances and tokens from screenshots and logs before attaching them anywhere.

### GitHub labels

The bug form applies the existing `bug` label. Labels cannot be created from files in the repo, so a repo admin needs to create these once (Issues > Labels > New label):

| Label | Used for |
|---|---|
| `S1-blocker` | Severity S1 |
| `S2-major` | Severity S2 |
| `S3-minor` | Severity S3 |
| `S4-cosmetic` | Severity S4 |

A GitHub bug with no severity label has not been triaged yet.

## Device and OS Test Matrix

### Platform baseline

The mobile app uses Expo SDK 51 with React Native 0.74 (`apps/mobile/package.json`). The minimum OS versions come from the SDK, not from settings in this repo; they were checked in the installed packages:

| | Minimum | Build target | Source |
|---|---|---|---|
| Android | API 23 (Android 6.0) | compile and target SDK 34 (Android 14) | `minSdkVersion = 23`, `compileSdkVersion = 34`, `targetSdkVersion = 34` in React Native 0.74's Android template; `expo-modules-core` 1.12 defaults to `minSdkVersion` 23 |
| iOS | iOS 13.4 | n/a | `min_ios_version_supported` is 13.4 in React Native 0.74; `expo-modules-core` 1.12 declares iOS 13.4 |

The customer app is portrait only (`orientation: portrait` in `apps/mobile/app.json`), so it is tested on phones. Tablets are tested for the admin app only. The app follows the system light or dark setting (`userInterfaceStyle: automatic`).

### Customer app (iOS and Android)

| Platform | Device | OS | Why | Available today |
|---|---|---|---|---|
| iOS | iPhone SE (small screen) | Current major iOS | Smallest supported screen | No (see [Gaps](#gaps)) |
| iOS | iPhone Pro Max (large screen) | Current major iOS | Largest screen | No |
| iOS | Any iPhone | Previous major iOS | Second supported major | No |
| Android | Pixel | Android 14 (API 34) | Reference device, the SDK's target API | Yes: the `Sisig_Pixel_API_34` emulator (Pixel 8 profile) from [LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md#4-create-the-emulator) |
| Android | Low-end Samsung A-series | The OS it ships with | Slow CPU, little memory, Samsung's One UI | No |
| Android | Any device or emulator | Android 6.0 (API 23) | The minimum the SDK supports | No |

"Current" and "previous" major iOS versions mean the versions current on the day of the test run. Record the exact versions in the test run. iOS versions between 13.4 and the previous major are supported by the SDK but are not in the matrix; a bug reported on one is still triaged as normal.

### Admin app

The admin app is a placeholder package today (`apps/admin`); its framework is decided in ADM-05 and the app is built from ADM-01. These rows apply once it exists.

| Device | Browser | Why | Available today |
|---|---|---|---|
| iPad | Safari (latest) | Tablet use in the restaurant | No |
| Android tablet | Chrome (latest) | Tablet use in the restaurant | No |
| **The client's counter device(s)** | _to identify with the owner_ | The device staff actually use at the counter | **Not identified yet** |
| Desktop (Mac or Windows) | Chrome (latest) | Back-office use | Not confirmed; can be installed on the team's Mac |
| Mac | Safari (latest) | Back-office use | Not confirmed; ships with macOS |
| Windows or Mac | Edge (latest) | Back-office use | Not confirmed; can be installed on the team's Mac. No Windows machine is confirmed |

### Settings checked on every device

- Light mode and dark mode.
- Large text: the largest standard text size (iOS: Settings > Accessibility > Display & Text Size > Larger Text; Android: Settings > Display > Font size at maximum). Screens must stay usable with no clipped text.

### Device inventory

Fill this in as devices are confirmed. Only the emulator is confirmed today.

| Device | OS | Physical, emulator or cloud | Owner or location | Confirmed |
|---|---|---|---|---|
| `Sisig_Pixel_API_34` (Pixel 8 profile) | Android 14 (API 34) | Emulator | The team's Mac ([LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md)) | Yes |
| _iPhone SE_ | | | | |
| _iPhone Pro Max_ | | | | |
| _Samsung Galaxy A-series (model)_ | | | | |
| _Android 6.0 (API 23) device_ | | | | |
| _iPad_ | | | | |
| _Android tablet_ | | | | |
| _Client counter device(s)_ | | | | |

### Gaps

| Gap | Why | How to cover it |
|---|---|---|
| All iOS testing | The team's Mac has no full Xcode, so no simulator or local build ([LOCAL-DEVELOPMENT.md](./LOCAL-DEVELOPMENT.md#ios)); release builds through EAS are not set up (DEVOPS-04) | Physical iPhones if the team or client owns them, or a cloud device service, both once EAS can produce an installable build |
| Low-end Samsung A-series | No physical Android device is confirmed | A team or client device, or a cloud device service |
| Android 6.0 (API 23) | Not set up on any device or emulator | A cloud device service, or an emulator if an image for API 23 runs on the team's Mac |
| iPad and Android tablet | Not confirmed | Team or client devices, or a cloud device service |
| Desktop browsers and Windows | Not confirmed; no Windows machine is confirmed | Install Chrome and Edge on the team's Mac; a cloud browser service for Windows |
| Client counter device(s) | Not identified yet | Identify with the owner and test on the real device |

**Cloud device service (proposal, nothing is set up).** A hosted real-device service, such as BrowserStack, Sauce Labs, LambdaTest or AWS Device Farm, covers the iOS, Samsung, API 23, tablet and Edge gaps. The choice and its cost need the owner's approval, recorded in the [decision log](./adr/README.md#client-decision-log) (the cost itself stays in Jira). Mobile testing on any of them needs an installable `.apk` or `.ipa` build, which depends on DEVOPS-04 (EAS) for iOS.

### Store requirements

Store rejection is an S1. Google Play sets a minimum target API level for new apps and updates, and Apple sets a minimum Xcode and iOS SDK for uploads; both rise every year. Expo SDK 51 targets API 34. Before the first store submission, check both stores' current requirements against the SDK in use and raise a ticket if an SDK upgrade is needed.

## Owner Actions

These parts of QA-04 cannot be done from the repo:

- Configure the Jira bug issue type with the fields in [Bug Reports](#bug-reports) (the Jira project is from PM-01).
- Create the GitHub severity labels listed above.
- Identify the client's counter device(s) with the owner and add them to the device inventory.
- Fill in the device inventory with the devices the team and client own.
- Choose a cloud device service, or confirm devices that cover the gaps.
- Have the owner confirm the SLA proposals.
