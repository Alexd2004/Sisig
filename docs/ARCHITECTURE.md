# Sisig Platform Architecture Guide

**Version 1.1** | **Updated:** November 2026 | **Describes:** `main` at `cd47f1e` (PR #19)

This guide explains how the Sisig Eh! rewards app fits together: the apps and packages in the monorepo, how they build, how navigation and sign-in gating work, how the session and data layer behave, and how the theme reaches components. Database detail lives in [SUPABASE.md](SUPABASE.md). Running the app on an Android emulator is covered in [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md).

## Table of Contents

1. [Overview](#overview)
2. [Monorepo and Build Order](#monorepo-and-build-order)
3. [DATA-01: Database Architecture](#data-01-database-architecture)
4. [PLAT-02: Navigation Architecture](#plat-02-navigation-architecture)
5. [PLAT-03: Session and Data Layer](#plat-03-session-and-data-layer)
6. [PLAT-06: Remote Config and Forced Update](#plat-06-remote-config-and-forced-update)
7. [PLAT-09: Internationalisation and Formatting](#plat-09-internationalisation-and-formatting)
8. [THEME-01: Design System](#theme-01-design-system)
9. [MORE-06: CMS Content Renderer](#more-06-cms-content-renderer)
10. [Claude Integration](#claude-integration)
11. [Integration Points](#integration-points)
12. [Development Workflow](#development-workflow)
13. [Deployment Strategy](#deployment-strategy)
14. [Summary of Key Decisions](#summary-of-key-decisions)
15. [Next Steps](#next-steps)
16. [Related Documents](#related-documents)

---

## Overview

Sisig is a mobile-first rewards and ordering app. The repository is a pnpm workspace orchestrated by Turborepo.

| Part | Path | What it is today |
|------|------|------------------|
| Mobile app | `apps/mobile` | Expo SDK 51 (React Native 0.74, React 18.2), Expo Router 3, TypeScript strict mode. Runs as a development build (a "dev client": a debug build of the app with Expo's developer tools). Expo Go is not supported. |
| Admin app | `apps/admin` | A `package.json` only. Every script echoes a placeholder message. The scaffold is planned (ADM-01). [ADR 0001](adr/0001-admin-web-framework.md) proposes a Vite + React SPA on Vercel, pending the owner's acceptance (added in ADM-05). |
| `@sisig/ui` | `packages/ui` | Brand tokens, Tamagui config, theme hooks, the core UI kit (THEME-02), and overlays and feedback states (Sheet, Dialog, Toast, skeletons, empty/error states; THEME-04). |
| `@sisig/i18n` | `packages/i18n` | Translations (i18next, one JSON file per namespace), the en-XA pseudo-locale, and the price, points, date and pickup-time formatters. Added in PLAT-09. |
| `@sisig/api` | `packages/api` | Supabase client factory, error normalisation, QueryClient factory, query keys, persistence allowlist, menu query hooks, order and redeem mutations, generated database types. |
| `@sisig/claude` | `packages/claude` | A wrapper around `@anthropic-ai/sdk` plus helper functions. No screen calls it yet (see [Claude Integration](#claude-integration)). |
| `@sisig/config` | `packages/config` | Shared `tsconfig.json`, ESLint and Prettier config. |
| Supabase | `supabase/` | Migrations, pgTAP tests, seed data, local stack config, and Edge Functions (`whoami` plus `_shared` helpers). |

Most screens are still placeholders. Home, Order, Rewards and Code show hard-coded sample content, and the auth screens are placeholders until AUTH-01 to AUTH-03. No screen reads data from Supabase yet. Today the app talks to Supabase Auth only: it restores the session, refreshes tokens, and signs out.

```mermaid
flowchart LR
  subgraph apps["apps/"]
    mobile["mobile<br/>Expo SDK 51 dev client"]
    admin["admin<br/>placeholder, ADM-01"]
  end
  subgraph pkgs["packages/"]
    ui["@sisig/ui"]
    i18n["@sisig/i18n"]
    api["@sisig/api"]
    claude["@sisig/claude"]
    config["@sisig/config"]
  end
  subgraph supa["Supabase"]
    auth["Auth"]
    rest["PostgREST"]
    edge["Edge Functions<br/>whoami"]
    db[("Postgres<br/>public and private schemas")]
  end
  anthropic["Claude API"]

  mobile --> ui
  mobile --> i18n
  ui --> i18n
  mobile --> api
  mobile --> claude
  admin -.-> config
  api -->|"getSession, token refresh, signOut"| auth
  api -.->|"query hooks exist, no screen uses them"| rest
  claude -.->|"no screen calls it"| anthropic
  rest --> db
  auth -->|"custom_access_token_hook"| db
  edge -.->|"verifies caller via /auth/v1/user"| auth
```

Solid arrows are calls the app makes on `main`. Dotted arrows are code that exists but that the app never runs, including the `whoami` Edge Function, which the app does not call yet.

---

## Monorepo and Build Order

`pnpm-workspace.yaml` includes `apps/*` and `packages/*`. Each app depends on shared packages through `workspace:*` versions, so pnpm links them as symlinks into the app's `node_modules`.

| Workspace | Build script | Workspace dependencies |
|-----------|--------------|------------------------|
| `@sisig/mobile` | none (Turborepo skips it; CI bundles it with `expo export`, and release builds are planned, DEVOPS-04) | `@sisig/ui`, `@sisig/i18n`, `@sisig/api`, `@sisig/claude`; `@sisig/config` (dev) |
| `@sisig/admin` | echo placeholder | `@sisig/config` (dev) |
| `@sisig/ui` | `tsc` to `dist/` | `@sisig/i18n`; `@sisig/config` (dev) |
| `@sisig/i18n` | `tsc` to `dist/` (copies the JSON resources) | `@sisig/config` (dev) |
| `@sisig/api` | `tsc` to `dist/` | `@sisig/config` (dev) |
| `@sisig/claude` | `tsc` to `dist/` | `@sisig/config` (dev) |
| `@sisig/config` | none | none |

```mermaid
flowchart LR
  mobile["@sisig/mobile"]
  admin["@sisig/admin"]
  ui["@sisig/ui"]
  i18n["@sisig/i18n"]
  api["@sisig/api"]
  claude["@sisig/claude"]
  config["@sisig/config<br/>no build step"]
  tamagui["@tamagui/core 1.144.4"]
  supabasejs["@supabase/supabase-js"]
  tanstack["@tanstack/react-query"]
  sdk["@anthropic-ai/sdk ^0.24"]
  i18next["i18next 25, react-i18next 15"]

  mobile --> ui
  mobile --> i18n
  ui --> i18n
  mobile --> api
  mobile --> claude
  mobile -.->|dev| config
  admin -.->|dev| config
  ui -.->|dev| config
  api -.->|dev| config
  claude -.->|dev| config
  ui --> tamagui
  api --> supabasejs
  api --> tanstack
  claude --> sdk
  i18n --> i18next
```

Workspace dependencies come from each `package.json`. Solid arrows are runtime dependencies; dotted arrows are dev dependencies. The bottom row shows the main third-party library behind each package.

### How Turborepo orders the work

`turbo.json` gives `build`, `dev`, `typecheck` and `test` a `^build` dependency: before a task runs in a workspace, Turborepo runs `build` in every workspace it depends on. `build` caches `dist/**`, `.expo/**` and `build/**`.

### How Metro finds the shared packages

There is no `metro.config.js`. Expo's default Metro config (from `expo/metro-config`) detects the workspace root. Each shared package's `package.json` points `main`, `types` and `exports` at `dist/index.js` and `dist/index.d.ts`. So Metro, Jest and `tsc` all read the built output, not `src/`. A fresh clone, or any change under `packages/*/src`, needs a build before Metro can serve it:

```bash
pnpm turbo run build --filter='@sisig/mobile^...'
```

The `^...` suffix selects every workspace the mobile app depends on, but not the app itself, which has no `build` script. After you pull new dependencies, restart Metro with `--clear`. CI runs the same build before it bundles the app with `expo export --platform android` (added in PR #16).

```mermaid
flowchart TB
  cmd["pnpm turbo run build<br/>--filter='@sisig/mobile^...'"]
  cfg["@sisig/config<br/>no build script, nothing to run"]
  tsc["tsc: @sisig/i18n first, then<br/>@sisig/ui, @sisig/api, @sisig/claude in parallel"]
  dist["packages/*/dist<br/>index.js and .d.ts files"]
  metro["Metro, Jest and tsc in apps/mobile<br/>resolve @sisig/* through main and exports"]
  run["expo start --dev-client<br/>or expo export in CI"]

  cmd --> cfg
  cfg --> tsc
  tsc --> dist
  dist --> metro
  metro --> run
```

`@sisig/ui` depends on `@sisig/i18n` (since PLAT-09), so Turborepo builds i18n first; the other builds run side by side. The app reads their `dist/` output, so a stale `dist/` means stale code on the device.

---

## DATA-01: Database Architecture

The full Supabase guide is [SUPABASE.md](SUPABASE.md). Conventions for migrations, policies and functions are in [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md). In short:

- **Postgres on Supabase.** Forward-only migrations live in `supabase/migrations/`. Never edit an applied migration; add a new one.
- **Row-Level Security (RLS).** Every table created in the `public` schema enables RLS. The `private` schema holds internal functions (for example `custom_access_token_hook`) and is not exposed through PostgREST.
- **Current `public` tables** (from `packages/api/src/database.types.ts`): `profiles`, `user_roles`, `products`, `orders`, `order_items`, `locations`, `loyalty_settings`, `points_ledger`, `point_balances`, `rewards`, `reward_redemptions`, `app_config` (PLAT-06), the CMS content tables `faq_items`, `legal_documents`, `legal_acceptances`, `verses`, `pages` and `home_banners` (added in DATA-10; see [CMS content](SUPABASE.md#cms-content-data-10)), and `store_settings`, `store_closures` and `favourites` plus the `store_public` view (added in DATA-09).
- **PR #19 (DATA-04)** dropped `public.users`, the `user_role` enum, and the legacy `loyalty_points` and `loyalty_transactions` tables. Identity now lives in `profiles` and `user_roles` (DATA-02). Loyalty now uses the ledger tables above.
- **Money is integer cents**, with non-negative checks.
- **Points change only through RPCs** (database functions called over PostgREST). The posting and redemption RPCs are planned (LOY-01, LOY-03, LOY-04).
- **Tests and types.** pgTAP tests live in `supabase/tests/database/` (`pnpm db:test`). `pnpm db:types` regenerates the TypeScript types from the local stack, and the CI `types-drift` job fails if the committed file differs.

---

## PLAT-02: Navigation Architecture

The app uses Expo Router 3, which turns files under `apps/mobile/app/` into routes. The entry point is `expo-router/entry` (`main` in `apps/mobile/package.json`). Folders in parentheses, such as `(tabs)` and `(auth)`, are route groups: they share a layout but do not appear in the URL, so `app/(auth)/login.tsx` is `/login`.

### Route tree

```mermaid
flowchart TB
  root["app/_layout.tsx<br/>root Stack and RootNavigator"]
  index["index.tsx<br/>Redirect to /home"]
  tabs["(tabs)/_layout.tsx<br/>bottom Tabs"]
  home["home/<br/>/home"]
  order["order/<br/>/order"]
  rewards["rewards/<br/>/rewards, SignInRequired"]
  codetab["code/<br/>/code, SignInRequired"]
  more["more/<br/>/more"]
  authg["(auth)/_layout.tsx<br/>Stack"]
  welcome["welcome.tsx"]
  login["login.tsx"]
  signup["sign-up.tsx"]
  verify["verify-email.tsx"]
  reset["reset-password.tsx"]
  redeem["redeem-confirm.tsx<br/>modal"]
  item["item/[id].tsx<br/>modal"]
  ai["ai-chat, ai-journal,<br/>ai-summarizer, ai-translator"]

  root --> index
  root --> tabs
  root --> authg
  root --> redeem
  root --> item
  root --> ai
  tabs --> home
  tabs --> order
  tabs --> rewards
  tabs --> codetab
  tabs --> more
  authg --> welcome
  authg --> login
  authg --> signup
  authg --> verify
  authg --> reset
```

Each tab is a folder with its own `_layout.tsx` (a Stack) and an `index.tsx` screen. The Rewards and Code layouts wrap their Stack in `SignInRequired`. No screen links to `item/[id]` or to the four AI routes yet.

### Root layout

`app/_layout.tsx` nests the providers in this order: `AppThemeProvider` (theme), `PersistQueryClientProvider` (query cache with disk persistence), `RemoteConfigProvider` (remote config and the update gate, PLAT-06), `SessionProvider` (session status), then `RootNavigator`.

At module level, `app/_layout.tsx` calls `SplashScreen.preventAutoHideAsync()`, so the splash screen stays up. `RootNavigator` then:

- Renders nothing until the session status is no longer `loading`, the Inter fonts have loaded or failed, and the remote config has read its disk cache (at most 2 seconds). A font failure falls back to the system font.
- Renders `ForcedUpdateScreen` instead of the Stack while the update gate is `blocked`, and skips its navigation effects then (see [PLAT-06](#plat-06-remote-config-and-forced-update)).
- Computes `resolveAuthRedirect` from the status, the route segments and a `returnTo` search parameter, and calls `router.replace` when it returns a path.
- Watches for a change from `signed-in` to `signed-out`. It then calls `router.dismissAll()` and `router.replace('/welcome')`.
- Declares `redeem-confirm` and `item/[id]` as modal screens.

### Auth gating and redirects

```mermaid
flowchart TB
  launch["App launch"] --> wait{"Session status known and<br/>fonts loaded or failed?"}
  wait -->|"no: render nothing, splash stays"| wait
  wait -->|yes| mount["Hide splash and mount root Stack"]
  mount --> route["Current route<br/>cold start: index.tsx redirects to /home"]
  route --> gate{"resolveAuthRedirect:<br/>signed in and inside (auth)?"}
  gate -->|yes| ret["router.replace to returnTo if it is a tab path,<br/>otherwise /home"]
  gate -->|no| which{"Which screen?"}
  which -->|"Home, Order, More, auth or modal"| open["Screen renders"]
  which -->|"Rewards or Code"| sir{"SignInRequired:<br/>signed in?"}
  sir -->|yes| open
  sir -->|no| prompt["Sign-in prompt"]
  prompt -->|"Sign in button"| login["router.push /login<br/>with returnTo"]
  out["Status changes from<br/>signed-in to signed-out"] --> welcome["router.dismissAll, then<br/>router.replace /welcome"]
```

Guests can browse Home, Order and More. Rewards and Code show a sign-in prompt instead of their stack. `sanitizeReturnTo` only accepts the five tab paths, so a `returnTo` parameter cannot send a user anywhere else. The login screen is a placeholder until AUTH-01 to AUTH-03, so nobody can sign in from the app yet.

### Tabs

- Five tabs: Home, Order, Rewards, Code, More. Each has a `tabBarAccessibilityLabel` (for example "Rewards tab") and a `TabIcon` from `@sisig/ui` (THEME-05) that draws the active tab in `primary` with a heavier stroke.
- The Tabs layout hides its own header. Each tab's Stack draws the header with colours from `useStackScreenOptions` (`src/navigation/stack-options.ts`).
- Tapping the active tab pops that tab's stack to its root. `popTabStackToRoot` (`src/navigation/pop-to-root.ts`) dispatches `POP_TO_TOP` to the nested stack only, so other tabs keep their stacks.
- The More tab shows Sign In (opens `/login` with `returnTo=/more`) or Sign Out (calls `useSession().signOut`). Its other menu items only log to the console for now.

### What each screen shows today

| Route | Content on `main` |
|-------|-------------------|
| `/home` | The soft update banner and the announcement banner when the remote config asks for them, then static welcome text, a sample special, "You have 0 points", and a list of quick links. |
| `/order` | Three hard-coded sample items with Add buttons that do nothing, and a $0.00 cart total. While `ordering_enabled` is false, an "Ordering is paused" card with the configured message instead. |
| `/rewards` | Points shown as 0, three sample rewards whose Redeem buttons open `/redeem-confirm`, and a "How it works" card. |
| `/code` | A placeholder QR area and a sample code behind a Show Code toggle. While the code is hidden, a leftover "Sign in to view your code" card with a Sign In button shows, even to signed-in users, and the button does nothing. |
| `/more` | Menu items and the Sign In or Sign Out item. |
| `(auth)` screens | `PlaceholderScreen` with a note saying the real screen is built in AUTH-01 to AUTH-03. Welcome has Log in, Sign up and Continue as guest buttons. |
| `/redeem-confirm`, `/item/[id]` | `PlaceholderScreen` with a note saying the real screen is built in a later ticket. |

### Keep tests out of `app/`

Expo Router treats every file under `app/` as a route, including test files. A test file there gets bundled as a screen and crashes the app on the device with "Property 'jest' doesn't exist". PR #18 moved the only such test to `src/navigation/index-redirect.test.tsx`. Put tests under `src/` and import screens with a relative path such as `../../app/index`.

---

## PLAT-03: Session and Data Layer

The shared code is in `packages/api`. The mobile wiring is in `apps/mobile/src/lib` and `apps/mobile/src/session`. PR #12 isolated the logout purge steps and made key creation single-flight. PR #15 connected the Supabase session source and the purge on sign-out.

### Supabase client

`src/lib/supabase.ts` creates the app's only Supabase client and QueryClient:

1. It reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Expo inlines `EXPO_PUBLIC_*` values into the bundle at build time, so only public values may use that prefix. The anon key is Supabase's publishable key. If either value is missing, the module throws when the app starts.
2. `createSupabaseClient(nativeSessionStorage, { url, anonKey })` (`@sisig/api`) calls `createClient` with the encrypted storage adapter, `autoRefreshToken: true`, `persistSession: true` and `detectSessionInUrl: false`.
3. `createQueryClient()` builds the QueryClient.
4. `attachSessionLifecycle(supabase, AppState)` runs token auto-refresh only while the app is in the foreground. It stops refresh when the app goes to the background or becomes inactive, and starts it again when the app is active.

### Encrypted session storage

`src/lib/session-storage.ts` is the `auth.storage` adapter that supabase-js uses for the session:

- A random 256-bit AES key (from `expo-crypto`) is stored in the device keystore through `expo-secure-store`, under `sisig_session_key`, with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`.
- Every value is encrypted with AES-256-GCM (`@noble/ciphers`) under a fresh 96-bit nonce. The ciphertext goes to AsyncStorage under `sisig.secure.v1:<key>` as JSON with `v`, `iv` and `ct` fields. Tokens never reach AsyncStorage in plaintext.
- Only the key lives in SecureStore, because a Supabase session can be larger than the roughly 2 KB a SecureStore value is meant to hold.
- An entry that fails to decrypt (tampered data, or the key was reset) returns `null` and is deleted, so the user signs in again. A keystore read error returns `null` but keeps the entry.
- Concurrent first writes share one key-creation promise, so two writes cannot each create a key.
- `clearSessionStorage()` removes every sealed entry and two legacy keys, and deletes the AES key. Both steps run even if one fails.

### Session lifecycle

`SessionProvider` (`src/session/session.tsx`) exposes `status` (`loading`, `signed-in` or `signed-out`) and `signOut` through `useSession()`. It takes a `SessionSource` with three methods: `restore`, `subscribe` and `signOut`. The app passes `createSupabaseSessionSource(supabase, queryClient)`, created once at module load in `app/_layout.tsx`.

```mermaid
sequenceDiagram
  autonumber
  participant More as More screen
  participant Nav as RootNavigator
  participant Prov as SessionProvider
  participant Src as Supabase session source
  participant Auth as supabase.auth
  participant Store as nativeSessionStorage
  participant Purge as signOutAndPurge

  Prov->>Src: subscribe(listener)
  Src->>Auth: onAuthStateChange(callback)
  Prov->>Src: restore()
  Src->>Auth: getSession()
  Auth->>Store: getItem(session key)
  Store-->>Auth: decrypted session or null
  Auth-->>Src: data.session
  Src-->>Prov: signed-in or signed-out
  Note over Prov: Ignored if an auth event arrived first
  Prov-->>Nav: status is known, splash hides
  Auth-)Src: auth event with session or null
  Src-)Prov: signed-in if a session exists, else signed-out
  alt User taps Sign Out on the More tab
    More->>Prov: useSession().signOut()
    Prov->>Src: signOut()
    Note over Src: signOutsInFlight becomes 1
    Src->>Purge: signOutAndPurge(client, queryClient)
    Purge->>Auth: signOut with scope local
    Auth-)Src: SIGNED_OUT
    Note over Src: A sign-out is in flight, so no second purge
    Src-)Prov: signed-out
    Purge->>Purge: clear query cache, session storage, persisted cache
    Purge-->>Src: resolves, or rethrows the sign-out error
    Note over Src: signOutsInFlight back to 0
  else Session ends elsewhere, for example a rejected refresh token
    Auth-)Src: SIGNED_OUT
    Note over Src: No sign-out in flight, so start the purge
    Src->>Purge: signOutAndPurge(client, queryClient)
    Src-)Prov: signed-out
  end
  Prov-->>Nav: status signed-out
  Nav->>Nav: dismissAll, then replace /welcome
```

The source maps every auth event to `signed-in` or `signed-out` by whether a session is present. It purges on every `SIGNED_OUT`, and the in-flight counter stops the `SIGNED_OUT` that its own `auth.signOut` call emits from starting a second purge.

### Logout purge

`signOutAndPurge` (`src/lib/logout.ts`) runs these steps in order:

1. `queryClient.cancelQueries()`.
2. `client.auth.signOut({ scope: 'local' })`. auth-js removes the local session even when the network call fails, and reports that failure as `{ error }` instead of throwing.
3. `queryClient.clear()` (in-memory cache).
4. `clearSessionStorage()` (sealed entries and the AES key).
5. `clearPersistedQueries()` (the query cache on disk).

Steps 3 to 5 each run in their own `try`/`catch`, and a failure is logged, not thrown. A sign-out failure, thrown or returned, is rethrown after the purge, so a purge error never replaces it. Any new per-user store must be added to this function.

### Queries, mutations and the persisted cache

- **QueryClient** (`packages/api/src/query-client.ts`): queries default to a 60-second `staleTime`. `shouldRetryQuery` retries only network and 5xx failures, up to 3 times. Mutations never retry.
- **Query keys** (`packages/api/src/query-keys.ts`): every key comes from the `keys` factory (`auth`, `menu`, `orders`, `loyalty`, `config`, `cms`, `profile`; `cms` added in MORE-06). Invalidate by prefix, for example `keys.menu.all()`.
- **Query hooks** (`packages/api/src/hooks/useMenu.ts`): `useMenu` (5-minute `staleTime`), `menuCategoriesQueryOptions` and `useMenuCategories` (10 minutes), and `useProduct` (5 minutes). Each takes the Supabase client as an argument.
- **Mutations** (`packages/api/src/mutations.ts`): `useCreateOrder` inserts into `orders` and `order_items` and invalidates `keys.orders.all()`. `useRedeemPoints` always throws `redeem_loyalty_reward RPC is not implemented yet` until the redemption RPC exists (planned, LOY-03). Both keep their invalidation when a caller passes its own `onSuccess` (PR #11). `optimisticUpdate` applies an update and rolls it back on error.
- **Persisted cache** (`apps/mobile/src/lib/query-persistence.ts`): `PersistQueryClientProvider` writes the cache to AsyncStorage under `sisig.query-cache`, unencrypted, with a 24-hour `maxAge` and buster `v1`. Only queries that hold data and whose key starts with an allowlisted prefix are written: `['menu']`, `['loyalty', 'rewards']` and `['cms']` (public CMS content, added in MORE-06). A query whose latest refetch failed (for example offline) still holds its last good data and is still written while that data is under 24 hours old, so a failed offline refetch does not wipe the disk copy; older data is dropped as before (changed in MORE-06; before, only queries with status `success` were written). Such a query restores with status `error` and its data, so screens should render `data` when present. Points, profile, orders and auth are never written to disk, and mutations are never persisted.

No screen calls these hooks or mutations yet.

### Error normalisation

Queries and mutations throw `normalizeError(error)` (`packages/api/src/client.ts`). The exception is `useRedeemPoints`, which makes no request and throws a plain `Error` until its RPC exists. It returns an `AppError` with a fixed, user-safe `message` and a stable `code`. The raw error stays in `details`.

| Source | Condition | `code` |
|--------|-----------|--------|
| PostgREST | empty code (no HTTP response) | `NETWORK_ERROR` |
| PostgREST | `42501` or `PERM` (RLS denied) | `PERMISSION_DENIED` |
| PostgREST | `PGRST301` (JWT rejected) | `SESSION_EXPIRED` |
| PostgREST | `PGRST116` or `NTFND` | `NOT_FOUND` |
| PostgREST | `23505` (unique violation) | `DUPLICATE` |
| PostgREST | any other code | `DATABASE_ERROR` |
| Auth | retryable fetch error / session missing / `invalid_credentials` | `NETWORK_ERROR` / `UNAUTHORIZED` / `INVALID_CREDENTIALS` |
| Auth | `session_not_found` or status 401 / status 500 or more / other | `SESSION_EXPIRED` / `SERVER_ERROR` / `AUTH_ERROR` |
| Edge Functions | HTTP 401 / 403 / 500 or more / other | `UNAUTHORIZED` / `FORBIDDEN` / `SERVER_ERROR` / `FUNCTION_ERROR` |
| Edge Functions | relay error / fetch error | `SERVER_ERROR` / `NETWORK_ERROR` |
| Anything else | | `UNKNOWN_ERROR` |

`isRetryableError` is true only for `NETWORK_ERROR` and `SERVER_ERROR`.

```mermaid
flowchart TB
  env[".env.local<br/>EXPO_PUBLIC_SUPABASE_URL<br/>EXPO_PUBLIC_SUPABASE_ANON_KEY"]
  sbfile["src/lib/supabase.ts<br/>throws if either value is missing"]
  factory["createSupabaseClient<br/>@sisig/api"]
  adapter["nativeSessionStorage<br/>AES-256-GCM"]
  secure[("expo-secure-store<br/>AES key")]
  async1[("AsyncStorage<br/>sisig.secure.v1:* ciphertext")]
  life["attachSessionLifecycle<br/>refresh only while active"]
  qc["createQueryClient<br/>staleTime 60 s, retry policy"]
  hooks["useMenu, useMenuCategories, useProduct<br/>useCreateOrder, useRedeemPoints"]
  keyf["keys factory<br/>query-keys.ts"]
  norm["normalizeError<br/>AppError with safe message and code"]
  rest["Supabase PostgREST"]
  persist["PersistQueryClientProvider<br/>persistOptions"]
  allow{"Successful query with a<br/>menu or loyalty rewards key?"}
  async2[("AsyncStorage<br/>sisig.query-cache")]
  mem["Memory only"]

  env --> sbfile
  sbfile --> factory
  adapter -->|"auth.storage"| factory
  adapter --> secure
  adapter --> async1
  sbfile --> life
  sbfile --> qc
  hooks --> keyf
  hooks -->|"client.from(...)"| rest
  hooks -->|"on error, except useRedeemPoints"| norm
  qc --> persist
  persist --> allow
  allow -->|yes| async2
  allow -->|no| mem
```

The session is encrypted on disk, while the persisted query cache is plain JSON, which is why only non-personal keys are on its allowlist. The hooks in the middle exist in `@sisig/api`, but no screen uses them yet.

---

## PLAT-06: Remote Config and Forced Update

The restaurant can switch off ordering or receipt scanning and force outdated apps to update without shipping a build. The values live in `public.app_config` (schema and RLS in [SUPABASE.md](SUPABASE.md#remote-config-app_config)). Until the admin team builds toggles, they are changed with SQL: see the [remote config runbook](runbooks/remote-config.md).

### Pieces

| Piece | Where | Job |
|-------|-------|-----|
| `appConfigQueryOptions`, `parseAppConfig`, `DEFAULT_APP_CONFIG` | `packages/api/src/remote-config.ts` | Fetch the raw `key`/`value` rows (key `keys.config.app()`, 5-minute `staleTime` and `refetchInterval`); validate each known key with zod; bundled fail-open defaults |
| `RemoteConfigProvider`, `useRemoteConfig` | `apps/mobile/src/config/remote-config.tsx` | Read the disk cache, fetch, refetch on foreground, save each good fetch, parse, compute the update gate |
| `useFeature('ordering' \| 'receiptScan')` | `apps/mobile/src/config/useFeature.ts` | `{ enabled, message }` for feature screens. The Order tab uses it |
| `evaluateUpdateGate` | `apps/mobile/src/config/update-gate.ts` | `none`, `soft` or `blocked` from the installed version, the platform, the config and its source |
| `getInstalledVersion` | `apps/mobile/src/config/installed-version.ts` | The installed version, from `Constants.expoConfig.version` |
| `setConfigReporter`, `reportConfigIssue` | `apps/mobile/src/config/reporter.ts` | Where config problems go: `console.warn` in development, nothing in release builds until PLAT-04 plugs in Sentry |
| `ForcedUpdateScreen`, `UpdateBanner`, `AnnouncementBanner`, `OrderingPausedCard` | `apps/mobile/src/components/` | The UI, built from `@sisig/ui` `Text` and `Button` |

### Flow

```mermaid
flowchart TB
  start["Launch, every 5 minutes,<br/>or return to foreground"] --> cache["Read last good rows<br/>AsyncStorage sisig.app-config<br/>(launch only)"]
  start --> fetch["Fetch app_config<br/>from PostgREST"]
  fetch -->|ok| save["Save rows to disk"]
  fetch -->|"failed"| keep["Keep what the app has"]
  save --> pick
  keep --> pick
  cache --> pick{"Rows to use?"}
  pick -->|"this session's fetch"| parse["parseAppConfig<br/>bad or unknown value: default + report"]
  pick -->|"disk cache"| parse
  pick -->|"none: first offline launch"| defaults["Bundled defaults<br/>source = defaults"]
  parse --> gate{"Update gate"}
  defaults --> nogate["Never blocks"]
  gate -->|"installed below min_supported_version_platform<br/>and a store URL is set"| block["ForcedUpdateScreen<br/>instead of the navigator"]
  gate -->|"installed below recommended_version"| soft["UpdateBanner on Home<br/>once per local day"]
  gate -->|otherwise| app["App as usual"]
  parse --> feature["useFeature: ordering off<br/>shows OrderingPausedCard"]
```

### Rules

- **Fail-open.** A failed fetch never blocks: the app keeps the config it already has. The bundled defaults block nothing (every version `0.0.0`), and the gate ignores them anyway (`source === 'defaults'`). An unknown installed version, a platform other than iOS or Android, and a missing store URL also mean no block. A missing store URL is reported.
- **Blocking from the cache is allowed.** A cached config came from the server, so a cold start offline still shows the update screen if the last good config required it.
- **Per-key validation.** One malformed value falls back to its own default; the other keys still apply. Unknown keys are ignored. Each distinct problem goes to the reporter once per app session. Store links must be https on `apps.apple.com` or `play.google.com`, and the Uber Eats link on `ubereats.com`, because the blocking screen opens them with `Linking.openURL`.
- **Own disk cache.** The config is saved under `sisig.app-config`, not in the TanStack persisted cache, because that one expires after 24 hours and is cleared on logout. The config is not personal data, so `signOutAndPurge` leaves it. The once-a-day banner date (`sisig.update-banner.last-shown`) is device-wide too.
- **Within 5 minutes or on next foreground.** The query refetches every 5 minutes while the app runs, and `RemoteConfigProvider` refetches on every change to `active`. TanStack's `focusManager` is not wired to `AppState`, so the provider does this itself, for the config only.
- **Not blocking the navigator.** The forced-update screen replaces the Stack rather than sitting on top of it, so modal routes cannot cover it and there is no back gesture to dismiss it.
- **Banner day counted on first render.** `UpdateBanner` records the day when it first renders on Home, even if another tab is in front, so a customer can miss that day's banner. It still never shows more than once a day.
- **Hooks from `@sisig/api` and React copies.** `@sisig/api` resolves React 18.3 while the app uses 18.2, so the app calls its own `useQuery` with `appConfigQueryOptions` instead of a hook exported from the package.

### Limitations

- **Installed version.** `expo-application` is not installed, and adding a native module needs a dev client rebuild. `getInstalledVersion()` reads `Constants.expoConfig.version`, the `version` from `app.json` embedded at build time. That is the installed build's version while the app has no `expo-updates`. When DEVOPS-05 adds `expo-updates` (OTA updates and `runtimeVersion`), switch the seam to `Application.nativeApplicationVersion`. OTA JS compatibility is DEVOPS-05's job, not this gate's.
- **Sentry.** Problems are not sent to Sentry yet. PLAT-04 initialises Sentry and calls `setConfigReporter`.
- **Receipt scanning** has no screen yet, so `useFeature('receiptScan')` has no caller. `uber_eats_url` is validated but not shown.
- **Admin toggles** are not built (admin team). `is_admin()` reads the token, so a demoted admin keeps write access until their token expires.

---

## PLAT-09: Internationalisation and Formatting

Added in PLAT-09. English (en-CA) is the only shipped language for v1, but every user-facing string in the shared UI kit and the app shell comes from translation files, so adding French later needs resource files and one registration entry, not component code changes. Full details: [packages/i18n/README.md](../packages/i18n/README.md).

| Piece | Where | Role |
|---|---|---|
| i18next instance | `packages/i18n/src/instance.ts` | The only i18next copy. Bundled resources, so init is synchronous; `setAppLocale()` switches language |
| Resource files | `packages/i18n/src/locales/<locale>/{ui,shell}.json` | `ui`: shared components. `shell`: tabs, headers, shell components and screens |
| Formatters | `packages/i18n/src/format.ts`, `useFormat()` | Prices (CAD), points, dates and pickup times. Default locale en-CA, time zone America/Edmonton |
| Pseudo-locale | `packages/i18n/src/pseudo.ts` | `en-XA`, generated from en-CA: accented, ~40% longer, bracketed |
| Locale selection | `apps/mobile/src/i18n/app-locale.ts` | At startup: `EXPO_PUBLIC_LOCALE` (dev builds), else the first device locale with resources (expo-localization), else en-CA |
| Lint | `apps/mobile/.eslintrc.js` | `react/jsx-no-literals` and a text-prop rule fail on raw strings in JSX in `app/` and `src/` |

Rules:

- Write no user-facing text in `apps/mobile` JSX; add it to `shell.json` and call `t()`. Values go in as interpolation (`{{total}}`), never by joining strings.
- Format money, points, dates and times only through `@sisig/i18n` (or `useFormat()` in components). Dates and times show the store's time zone, not the device's.
- Server-authored text (announcements, a custom paused message) is shown as written. The four AI demo screens are excluded from the lint rule with a `TODO(PLAT-09)` until the AI feature is scoped.
- Hermes (RN 0.74) has no `Intl.PluralRules` or `NumberFormat.formatToParts`; the formatters avoid them and pickup times set the hour cycle explicitly. A second language with different plural rules needs a PluralRules polyfill (see the package README).

To add a language: add `packages/i18n/src/locales/<tag>/` with one JSON file per namespace, and register it in `packages/i18n/src/locales/index.ts` (a test fails if you forget). No component code changes. Check the language's plural rules (Hermes needs a PluralRules polyfill for French) and clock (`hourCycleFor`); the package README has the checklist. The device language then selects it.

---

## THEME-01: Design System

### Design Philosophy

**Principle:** semantic tokens define appearance. Components reference semantic names such as `primary` or `foregroundMuted`, never raw colours.

```mermaid
flowchart LR
  brand["theme/brand.ts<br/>palette, brandColors, lightTheme, darkTheme,<br/>brandFonts, FONT_SCALE_CAP"]
  tcfg["tamagui.config.ts<br/>createTamagui: tokens, themes,<br/>Inter fonts, shorthands"]
  provider["AppThemeProvider<br/>TamaguiProvider and Theme,<br/>scheme from useColorScheme"]
  hooks["useAppColors and useThemedStyles<br/>theme/hooks.ts"]
  comps["Button, Text, TextInput<br/>@sisig/ui"]
  screens["App screens<br/>StyleSheet factories"]
  contrast["contrast.test.ts<br/>WCAG AA 4.5:1"]
  noraw["no-raw-colors tests<br/>ui and mobile"]

  brand --> tcfg
  tcfg --> provider
  provider --> hooks
  hooks --> comps
  hooks --> screens
  comps --> screens
  contrast -.->|checks| brand
  noraw -.->|checks| screens
```

Brand values live only in `brand.ts`. The Tamagui config turns them into themes, the provider picks light or dark from the OS, and the hooks hand resolved colours to components and screens. Two tests guard the chain.

### Tokens

`packages/ui/src/theme/brand.ts` has three layers:

- `palette`: the raw hex values. `tamagui.config.ts` registers them as Tamagui colour tokens, and the themes map semantic names to them. Components use the semantic names, not palette entries.
- `SEMANTIC_TOKENS`: 20 names (`background`, `surface`, `surfaceMuted`, `foreground`, `foregroundMuted`, `placeholder`, `border`, `primary`, `primaryPressed`, `primaryForeground`, `accent`, `accentForeground`, `success`, `successForeground`, `warning`, `warningForeground`, `danger`, `dangerForeground`, `bubble`, `bubbleForeground`).
- `lightTheme` and `darkTheme`: each maps every semantic name to a palette value.

Added in DSGN-07: the brand red, black and white were sampled from the client's logo (`palette.brandRed`, `brandColors`). `brandRed` itself fails AA for text, so `primary` uses accessible reds (`brandRed600` light, `brandRed300` dark) and `accent` is black in light and white in dark. Success, warning and danger colours and the fonts are still placeholders. Token purposes, the logo files and the native icon and splash config are in [BRAND-ASSETS.md](./BRAND-ASSETS.md) (added in DSGN-07).

### Tamagui Configuration

- `packages/ui/src/tamagui.config.ts` calls `createTamagui` with size, space, radius and zIndex tokens, `palette` as the colour tokens, the `light` and `dark` themes, Tamagui shorthands, and `heading` and `body` fonts built with `createInterFont`. Settings include `allowedStyleValues: 'somewhat-strict'` and `disableRootThemeClass: true`.
- Tamagui is pinned at 1.144.4 to stay on React 18.2, which the app runs.
- The file declares `TamaguiCustomConfig` so Tamagui's types know the config:

```typescript
declare module '@tamagui/core' {
  interface TamaguiCustomConfig extends Conf {}
}
```

### Using colours in components

Components do not use Tamagui styled components today. They build React Native styles from resolved semantic colours:

```typescript
import { StyleSheet } from 'react-native';
import { Text, useThemedStyles, type AppColors } from '@sisig/ui';

const createStyles = (c: AppColors) =>
  StyleSheet.create({
    title: { color: c.primary },
  });

export function Title(): JSX.Element {
  const styles = useThemedStyles(createStyles);
  return <Text style={styles.title}>Buy now</Text>;
}
```

`useAppColors()` reads the active Tamagui theme and returns every semantic colour. `useThemedStyles(factory)` rebuilds the styles only when the theme changes. Keep the factory at module level.

### Dynamic Type Support

`Text` and `TextInput` from `@sisig/ui` set `maxFontSizeMultiplier` to `FONT_SCALE_CAP` (1.5) and clamp any larger value a caller passes. Text grows with the OS font size setting up to 1.5x, so layouts keep their shape. App code must use these wrappers, not the React Native components.

Long-form reading content opts into `<Text fontScale="reading">`, which caps at `READING_FONT_SCALE_CAP` (2, so 200%) instead. Only scrolling prose with no fixed layout uses it; `CmsContent` does (added in MORE-06).

### Light/Dark Theme Switching

`apps/mobile/src/components/AppThemeProvider.tsx` reads `useColorScheme()`, sets the Tamagui theme, and sets the status bar style. It switches while the app runs. There is no in-app override in v1. `app.json` sets `userInterfaceStyle: "automatic"`.

### Fonts

The placeholder fonts are Inter 400 and 600 from `@expo-google-fonts/inter`. They are embedded at build time through the `expo-font` plugin in `apps/mobile/app.json` and loaded at runtime with `useFonts` in `app/_layout.tsx`. The font keys must match `brandFonts`.

### Contrast and raw-colour tests

- `packages/ui/src/theme/contrast.test.ts` checks that both themes define every semantic token, and that 26 foreground/background pairs reach WCAG AA 4.5:1 in both themes. Only the decorative `border` token is not covered. It runs under `pnpm test`, which CI runs on every pull request.
- `packages/ui/src/no-raw-colors.test.ts` and `apps/mobile/src/no-raw-colors.test.ts` fail if a non-test `.ts` or `.tsx` file (other than `brand.ts`) contains a quoted hex colour such as `'#FFFFFF'`.

### Rebrand

1. Change the values in `packages/ui/src/theme/brand.ts` (`palette`, `lightTheme`, `darkTheme`). Run `pnpm test`: the contrast test fails if any pair falls below AA.
2. Replace the Inter placeholders: update `brandFonts` in the same file, the font files listed under the `expo-font` plugin in `apps/mobile/app.json`, and the font imports in `apps/mobile/app/_layout.tsx`.
3. Rebuild and check:

```bash
pnpm -F @sisig/ui build
pnpm test
pnpm -F @sisig/mobile typecheck
```

Screens pick up the new colours with no component changes.

---

## MORE-06: CMS Content Renderer

Added in MORE-06. Renders the Markdown bodies of the DATA-10 CMS tables (`pages.body_md`, `legal_documents.body_md`, `faq_items.answer_md`) and caches them for offline reading. Consumers: MORE-04 (FAQ), MORE-05 (static pages), RWD-03 and RWD-05 (terms). The tables and `current_legal_document` come from DATA-10 (see [CMS content](SUPABASE.md#cms-content-data-10)); the tests use fixtures shaped like its rows.

### Pieces

| Piece | Where | What it does |
|-------|-------|--------------|
| `parseMarkdown` | `packages/ui/src/cms/markdown.ts` | Zero-dependency parser for a Markdown subset, producing typed blocks and inline nodes. |
| `classifyLink`, `isAllowedImageSource` | `packages/ui/src/cms/links.ts` | Link allow-list: `sisig://` is internal, `http(s)://` with a host is external, everything else is inert. Images load only over https. |
| `CmsContent` | `packages/ui/src/cms/CmsContent.tsx` | Renders the blocks with `Text`/`Heading` and semantic colours. Calls `onLinkPress` for actionable links. |
| `cmsDocumentQueryOptions`, `cmsCollectionQueryOptions` | `packages/api/src/cms.ts` | Query options and zod row parsing for pages (by slug), the legal document in effect (`current_legal_document`) and FAQ items. |
| `useCmsDocument`, `useCmsCollection` | `apps/mobile/src/cms/useCms.ts` | The app's hooks over those options, with refetch on foreground. |
| `AppCmsContent` | `apps/mobile/src/cms/AppCmsContent.tsx` | `CmsContent` wired to expo-router (internal links) and expo-web-browser (external links). |

### Why a small parser instead of a Markdown library

The content needs headings, paragraphs, lists, emphasis, links and images. `react-native-markdown-display` (the common React Native choice) is barely maintained, brings `markdown-it` and its dependencies (about 100 KB minified), styles its output outside our tokens, and depends on configuration to keep HTML out. The subset parser is about 700 lines with comments, adds no dependency, has no HTML code path at all, and renders straight through the UI kit. Unsupported syntax (HTML, entities, tables, autolinks, reference links) stays literal text.

Supported: `#` to `######` headings (4 to 6 render as level 3), paragraphs, nested bullet and ordered lists, blockquotes, `---` rules, fenced code (literal text), `**strong**`, `*em*`, `` `code` ``, `[links](url "title")`, `![images](url)`, backslash escapes and hard line breaks.

### Rules

- **No raw HTML.** Nothing is ever rendered as HTML; tags show as the literal characters an editor typed. The DATA-10 check constraints reject HTML too, as defence in depth.
- **Link allow-list.** Only `sisig://` and `http(s)://` links are pressable (`accessibilityRole="link"`, primary colour, underline). `mailto:`, `tel:`, `javascript:`, `data:`, relative and malformed links, and `http(s)` URLs with user info, render as plain text. Internal links to screens the app does not have also render as plain text.
- **Internal links** go through `deepLinkToHref` (`apps/mobile/src/cms/cms-links.ts`): the five tabs and `sisig://item/<uuid>`. It is temporary: UXQ-13's `resolveAppRoute` replaces it.
- **External links** open with `WebBrowser.openBrowserAsync` (SFSafariViewController / Chrome Custom Tabs), so the reader stays in the app.
- **Images** load only from https URLs, full width with the image's own aspect ratio (16:9 until the image has loaded; the size comes from the load, so it is downloaded once). An image with alt text is announced with it; one without is hidden from screen readers. A failed image is removed. A linked image (`[![alt](src)](href)`) shows its alt text as the link.
- **Lists.** Ordered numbers are read by screen readers (legal clauses are referred to by number); bullets are decorative and hidden.
- **Parser cost.** Closing delimiters and brackets are precomputed, and link attempts are capped, so hostile input (thousands of unclosed `*` or `[`) parses in milliseconds rather than seconds. Tests time 60 KB hostile inputs.
- **Dynamic type.** Every text node uses `fontScale="reading"` (up to 200%) and nothing has a fixed height or line limit, so text wraps instead of clipping. Put `CmsContent` inside a scroll view.
- **Theme.** Colours come from `useAppColors`, so light and dark mode follow the OS.

### Caching and offline

- Keys: `keys.cms.page(slug, locale)`, `keys.cms.legal(docType, locale)`, `keys.cms.collection('faq', locale)`. `['cms']` is on the persisted allowlist, so content is read from disk offline after the first successful load.
- `staleTime` 24 hours, `gcTime` 24 hours. `gcTime` must be at least the persister's 24-hour `maxAge`: with the 5-minute default, a page the reader left would be garbage collected and dropped from the disk cache.
- **Refetch on foreground.** TanStack's `focusManager` is not wired to `AppState` in the app, so the hooks subscribe to `AppState` themselves and refetch when the app becomes active, even within `staleTime` (an editor may have just published). Other queries are unaffected.
- **Metadata.** `CmsDocument` exposes `version` and `effectiveDate` (legal documents), `updatedAt`, `title` and `heroImagePath` (pages). A document is `null` when nothing is published for that slug or type and locale.
- **Hooks live in the app.** Like `appConfigQueryOptions`, `@sisig/api` exports query options only, because a hook exported from it would resolve a different React copy (see PLAT-06).

### Limitations and follow-ups

- Offline copies are written while under 24 hours old, and the disk cache expires 24 hours after its last write, so a copy can be up to about 48 hours old when read. They are refetched on foreground and on mount when stale; a failed refetch keeps the cached copy (see PLAT-03, persisted cache). `signOutAndPurge` clears them on logout.
- `*emphasis*` uses `fontStyle: 'italic'`, but only `Inter_400Regular` and `Inter_600SemiBold` are loaded. Android slants the regular face; iOS may render it upright until an italic face is loaded with the licensed brand fonts. Code has no monospace face either; it is marked by a background.
- Emphasis follows simpler rules than CommonMark: an opener closes at the first suitable delimiter run after it, so `*a *b* c*` does not nest and `*a**` stays literal. Emphasis closers and code spans are matched over the whole body, so in rare mixes (`*a `b* c`*`) emphasis can end inside a code span, or a link next to one stays plain text. It never makes HTML render or an unsafe link pressable.
- No locale fallback: a missing `fr-CA` page returns `null`, it does not fall back to `en-CA`.
- `hero_image_path` is exposed but not rendered: the storage buckets arrive with DATA-11.
- Follow-ups now that THEME-05, THEME-04 and PLAT-09 are merged: images should move to `AppImage`, and consumer screens should show `Skeleton` while loading and `ErrorState` on failure. Any user-facing strings go through the translation files; this renderer adds none (list bullets and numbers are not translated text).

---

## Claude Integration

`@sisig/claude` wraps `@anthropic-ai/sdk` (`^0.24`) in a `ClaudeClient` class and adds translation, code-analysis and document-generation helpers. In the app:

- `app/ai-chat.tsx`, `ai-journal.tsx`, `ai-summarizer.tsx` and `ai-translator.tsx` are UI only. They show fixed placeholder text and make no API call. `ai-chat` uses `ConversationManager` (local message history) and `ai-translator` uses `SUPPORTED_LANGUAGES`. No screen links to these routes.
- `src/hooks/useAI.ts` and `src/hooks/useImageAnalysis.ts` exist, but no screen uses them. `useImageAnalysis` never calls the API.

> **Warning:** `ClaudeClient` reads `ANTHROPIC_API_KEY` from `process.env` when no key is passed. Expo inlines only `EXPO_PUBLIC_*` variables, so that value is not in the app bundle, and `new ClaudeClient()` throws in the app. Do not work around this with an `EXPO_PUBLIC_` variable or by passing a key to `useAI`: anything in the bundle can be extracted from the installed app.

The package and its limits are documented in [packages/claude/README.md](../packages/claude/README.md) and [CLAUDE_SKILLS.md](../CLAUDE_SKILLS.md).

### THEME-02: Core UI Kit

Feature screens (and admin via THEME-07) build on these primitives from `@sisig/ui`, all exported from `packages/ui/src/index.ts`. Visuals use the THEME-01 placeholder tokens until DSGN-01/DSGN-02 land.

| Area | Components |
|------|------------|
| Typography | `Text` (`variant` body/caption, `tone` default/muted/danger), `Heading` (`level` 1-3, header role) |
| Layout | `Screen` (safe area, keyboard avoidance, optional scroll), `Card`, `ListItem`, `Divider`, `SectionHeader` |
| Actions | `Button` (primary/secondary/ghost/destructive, `loading`, `disabled`), `IconButton` |
| Display | `Badge`/`Chip` (neutral/accent/success/warning/danger), `Points`, `Price` |
| Forms | `Input` (`preset`: email/password/newPassword/oneTimeCode/phone), `TextArea`, `FormField`, `Switch`, `Checkbox` |

**Accessibility rules built into the kit:**
- Every interactive component has a role, a label, a disabled state and a 44x44 pt minimum target (`MIN_TOUCH_TARGET`; `IconButton` adds `hitSlop` when drawn smaller). `Button` and `IconButton` also expose `busy`.
- An async `onPress` (one that returns a promise) puts `Button`/`IconButton` in the loading state and ignores presses until it settles, so forms cannot double submit. A rejection is not swallowed (it surfaces as an unhandled rejection, as with a plain `Pressable`), so handlers catch their own errors to show error UI.
- Pressable `Card` and `ListItem` rows are a single accessibility element: `Card` requires an `accessibilityLabel` with `onPress`, and `ListItem` reads meaningful trailing content through `trailingAccessibilityLabel`.
- `FormField` errors are announced: the error container is an Android polite live region (TalkBack), and on iOS the message is sent with `AccessibilityInfo.announceForAccessibility`, because VoiceOver has no live regions. The control's accessibility label also includes the current error.
- All text goes through `Text`/`TextInput`, so OS font scaling stays on and capped at `FONT_SCALE_CAP`.

**Haptics:** primary `Button` presses call `useHaptics().impactLight()`, and THEME-04 toasts call `notificationSuccess()` / `notificationError()`. Without a `HapticsProvider` every method is a no-op, so the kit needs no native module. UXQ-08 added the real implementation (expo-haptics, mounted in `app/_layout.tsx`), `selection()` and `notificationWarning()`, and `useHaptics().play(event)` with the conventions table. Screens use `play()`; the primitives are for kit components (a grep test checks the app). See [HAPTICS.md](HAPTICS.md).

**Formatting:** `formatPoints` (`1250` -> `'1,250 pts'`) and `formatPrice` (integer cents, `1499` -> `'$14.99'`, en-CA/CAD) moved to `@sisig/i18n` in PLAT-09 (see [PLAT-09](#plat-09-internationalisation-and-formatting)). `@sisig/ui` re-exports them, and `Price`, `Points`, `FormField` and `Checkbox` take their text from the `ui` namespace.

**Safe area:** `react-native-safe-area-context` is a peer dependency of `@sisig/ui` (already in the dev client). expo-router's root provides the `SafeAreaProvider`.

### THEME-04: Feedback and Overlays

Added in THEME-04. Built from the THEME-02 kit and React Native core (`Modal`, `Animated`, `PanResponder`, `Keyboard`, `AccessibilityInfo`), so no new dependency or dev client rebuild. Nothing is wired into app screens yet: PLAT-07 mounts `ToastProvider` and `OfflineBanner` and uses the states.

| Component | Path | Use |
|-----------|------|-----|
| `Sheet` | `src/overlays/Sheet.tsx` | Bottom sheet for item options and redeem confirmation. `snapPoints` (fractions of the space under the top inset, default `[0.5, 0.9]`; sorted ascending, equal heights merged, and the indices of `initialSnapIndex` and `onSnapChange` refer to that ascending list), pinned `footer`. |
| `Dialog` | `src/overlays/Dialog.tsx` | Destructive confirmation (delete account, cancel order). Required verb-first `confirmLabel` and `cancelLabel`. |
| `ToastProvider`, `useToast` | `src/overlays/Toast.tsx` | `useToast().show({ message, variant: 'success' \| 'error' \| 'info' })`, `dismiss(id?)`. `bottomOffset` on the provider lifts toasts above a tab bar. The API object keeps its identity, so it is safe in effect dependencies. |
| `Skeleton`, `SkeletonLayout` | `src/feedback/Skeleton.tsx` | `variant` `list` (ListItem rows), `card` (Card), `detail` (hero, title, text). |
| `Spinner` | `src/feedback/Spinner.tsx` | Themed `ActivityIndicator`, announced as a busy progress bar. |
| `EmptyState`, `ErrorState` | `src/feedback/` | `illustration`, `title`, `body` and a required action (`action` / `onRetry`). |
| `OfflineBanner` | `src/feedback/OfflineBanner.tsx` | Presentational: the caller passes `visible`; PLAT-07 owns connectivity. |
| `useReduceMotion` | `src/useReduceMotion.ts` | The OS Reduce Motion setting, live, from one app-wide subscription. |

**Behaviour and accessibility rules:**
- **Sheet:** drag the handle or header between snap points; releasing it below 75% of the lowest snap height (a drag down of more than a quarter of it), or a fast fling down from the lowest snap point, closes the sheet. If the parent keeps it open, it springs back. Screen-reader users resize with the adjustable handle (swipe up/down) and close with the Close button, the VoiceOver escape gesture or the Android back button. On iOS the sheet moves above the keyboard (including QuickType and hardware-keyboard frame changes); on Android the Modal window resizes itself. The snap maths (`sheetMath.ts`) and the pan handlers are unit tested; the real gesture, keyboard behaviour and Android top inset need a device check.
- **Dialog:** only the confirm button runs `onConfirm`. Cancel, the backdrop, the escape gesture and the back button all cancel, and none of them work while an async confirm is running. Focus starts on the title and the cancel button comes before the destructive one.
- **Focus trap:** Sheet and Dialog render in a `Modal`, a separate window that VoiceOver and TalkBack cannot leave; the panel also sets `accessibilityViewIsModal` for VoiceOver. When the Modal has been presented (`onShow`, or straight away when reopened during its close animation), screen-reader focus moves to the title. Focus is not restored to the trigger on close (React Native has no API for the focused element).
- **Toast:** one toast at a time, and taps pass through it (it has no actions); later ones queue in order and never overlap. Defaults are 4 s (6 s for errors), stretched to Android's accessibility timeout setting. When a toast appears, success and error play the matching haptic (real on device since UXQ-08), so a screen that shows a success toast does not also call `play()` for the same moment. Screen readers announce it: VoiceOver through `announceForAccessibility`, TalkBack through an always-mounted live region (assertive for errors). Toasts render under an open `Modal`, so show "Points added!" after the redeem sheet closes.
- **Reduced motion:** Sheet, Dialog and Toast appear and disappear without sliding, fading or scaling, and skeletons do not pulse. Skeletons use an opacity pulse, not a moving shimmer. `Spinner` is the system indicator and keeps spinning.
- **Skeletons are hidden from screen readers.** The screen says it is loading in its own way (for example `Spinner`).
- **Copy:** error and empty states always have an action. `ErrorState` defaults to "We couldn't load this" / "Something went wrong on our end. Please try again." / "Try again", and announces its title and body when it appears (on both platforms, because it mounts in place of content and has no pre-mounted live region). Copy never blames the user.
- **`scrim` token:** a translucent backdrop colour in both themes (`brand.ts`). It is decorative and never under text, so the contrast test leaves it out, as it does `border`.

### THEME-05: Icons, Images and Illustrations

Added in THEME-05. All of it is exported from `@sisig/ui`. Licences for every icon and illustration are in [licences.md](licences.md).

**New native modules.** THEME-05 adds `react-native-svg` (15.2.0) and `expo-image` (~1.13.0), the versions Expo SDK 51 expects. Both are peer dependencies of `@sisig/ui` and dependencies of `apps/mobile`. Rebuild the dev client (`expo run:android`) after pulling this change; an older dev client fails with an "RNSVG" or "ExpoImage" native view error.

#### Icons

```tsx
<Icon name="pointsCoin" size="md" color="accent" accessibilityLabel="Points" />
<Icon name="chevronRight" />  // decorative: hidden from screen readers
```

| Prop | Values |
|------|--------|
| `name` | A key of the `ICONS` registry (`packages/ui/src/icons/registry.ts`). TypeScript rejects unknown names. |
| `size` | `sm` 16, `md` 20, `lg` 24 (default), `xl` 32, or a number of pt |
| `color` | A semantic token (`foreground` by default). Raw colours are not accepted. |
| `strokeWidth` | Defaults to 2 |
| `accessibilityLabel` | Only when the icon alone carries meaning. Without it the icon is decorative: `accessibilityElementsHidden` (iOS) and `importantForAccessibility="no-hide-descendants"` (Android). |

- **Registry.** 16 Lucide icons and 6 custom icons: `sisigPlate`, `riceBowl`, `pointsCoin`, `qr`, `receipt`, `deliveryBike`. The custom ones are PLACEHOLDER art until DSGN-01 (listed in `PLACEHOLDER_ICON_NAMES`). To add or replace an icon, change one line in the registry; a custom icon is a component taking `{ size, color, strokeWidth }` (`GlyphProps`) that draws only with `color`.
- **Why Lucide is copied, not imported.** `@tamagui/lucide-icons` exports about 1,760 icons from one barrel. Metro in SDK 51 neither tree-shakes nor reads the package's per-icon `exports`, so importing it grew the Android bundle from 4.1 MB to 7.4 MB. The 16 icons the app uses are copied into `packages/ui/src/icons/lucide.tsx` instead (the bundle is 4.3 MB with THEME-05, including `react-native-svg` and `expo-image`). To add one, copy the child elements of its SVG from lucide.dev into a new function there, drop the stroke attributes (`GlyphSvg` sets them), register it and list it in [licences.md](licences.md).
- **Tab icons.** `TabIcon` takes `name` and `focused` (React Navigation's `tabBarIcon` argument). Active: `primary` and a 2.5 stroke. Inactive: `foregroundMuted` and a 2 stroke. The tab layout sets its label tint colours from the same `TAB_ICON_COLORS`, and the stroke change means colour is not the only cue. It is always decorative because the tab button carries the label.

#### AppImage

```tsx
<AppImage uri={item.imageUrl} blurhash={item.blurhash} preset="thumbnail" accessibilityLabel={item.name} />
<AppImage uri={heroUrl} preset="card" decorative />
```

- **Accessibility.** Pass `accessibilityLabel` (announced as one image) or `decorative` (hidden). TypeScript rejects neither and both. A blank label (for example an empty menu item name) is treated as decorative rather than announced as an unnamed image.
- **Sizing.** The preset sets the box and the request size; use `style` for margins and alignment, not to resize the box.
- **Presets.** `thumbnail` is a fixed 72x72 pt box for list rows. `card` fills its container's width at 16:9; requests assume a 400 pt wide layout.
- **Loading.** The container is filled with `surfaceMuted`. A `blurhash`, when given, is drawn on top until the image arrives, then expo-image crossfades in 150 ms (opacity only).
- **Never broken.** A `null`, `undefined` or blank `uri`, or a failed load (`onError`), shows the branded fallback: the `sisigPlate` icon in `foregroundMuted`, plus "Photo coming soon" on `card`. A new `uri` clears the failure, so recycled list rows recover, and a failed image retries when the app comes back to the foreground after being in the background (for example after being offline). It does not retry while the app stays open; a missing photo (404) is retried on each return, which is cheap.
- **Caching.** `cachePolicy="memory-disk"`, with `recyclingKey` set to the URI for list recycling.
- **Sized requests.** `storageImageUrl` rewrites a public Supabase Storage URL (`/storage/v1/object/public/...`) to the transformation endpoint (`/storage/v1/render/image/public/...?width=&height=&quality=70&resize=`). The size is the preset in pt times the pixel ratio, capped at 3x: a thumbnail is 216x216 px. Other URIs pass through unchanged.

**Transformations are off by default.** Supabase image transformations are a paid-plan feature; with them on but unavailable, every request fails and the fallback shows. So AppImage requests the original URI until the app is wrapped in `<ImageConfigProvider value={{ storageTransforms: true }}>`. The menu image buckets (DATA-11) decide this:

- If the plan has transformations, turn the switch on.
- If not, DATA-11 stores pre-sized renditions (a thumbnail of at most 216x216 px) and passes the thumbnail rendition's URI to AppImage.

**Verifying the 150 KB thumbnail budget** (THEME-05 AC, deferred until DATA-11 has real images): open a menu list on a device, watch the image requests in the React Native DevTools network panel (or a proxy such as Proxyman), and check that each thumbnail response is under 150 KB.

#### Empty-state illustrations

`<Illustration name="emptyBag" />` with `emptyBag`, `noOrders`, `noRewards` and `noResults`. They are 160 pt by default, coloured from the theme (so they follow light and dark mode), and decorative unless given an `accessibilityLabel`. They are PLACEHOLDER art until DSGN-01. THEME-04's `EmptyState` places them; this ticket only draws them.

---

## Integration Points

### Database to frontend types

1. Migrations define the schema.
2. `pnpm db:types` generates `packages/api/src/database.types.ts` from the local Supabase stack.
3. Code imports the types with `import type { Database } from '@sisig/api'`, and the hooks use `SupabaseClient<Database>`.
4. The CI `types-drift` job regenerates the file and fails if it differs from the committed one.

### Auth to database

The local stack config (`supabase/config.toml`) enables a custom access token hook, `private.custom_access_token_hook`, which adds an `app_role` claim to access tokens. See [SUPABASE.md](SUPABASE.md).

### Edge Functions

`supabase/functions/whoami` answers `GET` with the caller's id, email and app role, after it verifies the caller's token against `/auth/v1/user`. Shared helpers for auth, CORS and error envelopes are in `supabase/functions/_shared`. The mobile app does not call any Edge Function yet. When it does, `normalizeError` already maps Functions errors.

### Theme to components

See the diagram in [THEME-01: Design System](#theme-01-design-system).

---

## Development Workflow

### Getting Started

The step-by-step setup, including the Android emulator, is in [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md). In short:

```bash
pnpm install

# Create apps/mobile/.env.local (gitignored) with
# EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY

# Build the shared packages that Metro reads from dist/
pnpm turbo run build --filter='@sisig/mobile^...'

# First run: build and install the dev client, then start Metro
pnpm -F @sisig/mobile exec expo run:android

# Later runs: start Metro for the installed dev client
pnpm -F @sisig/mobile dev
```

The team runs the app on an Android emulator against the hosted Supabase dev project. iOS is not set up yet, because it needs a full Xcode install. A local Supabase stack (`pnpm db:start`, Docker required) is only needed for database work. See [SUPABASE.md](SUPABASE.md).

### Creating a New Feature

1. **Schema (if needed).** Run `pnpm db:new <name>`, write the migration with RLS policies, then `pnpm db:reset` and `pnpm db:types`. Follow [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md). Points, redemptions and orders change only through RPCs or Edge Functions.
2. **Data access.** Add keys to the `keys` factory. Add a `xxxQueryOptions(client)` function and a thin `useXxx` hook in `packages/api`, and throw `normalizeError(error)`. Rebuild the package.
3. **Screen.** A new tab is a folder `app/(tabs)/<name>/` with a `_layout.tsx` (a Stack using `useStackScreenOptions`) and an `index.tsx`, plus a `Tabs.Screen` in `app/(tabs)/_layout.tsx`. Add its path to `TAB_PATHS` in `src/navigation/auth-gate.ts` if it should be a `returnTo` target. Wrap the stack in `SignInRequired` if guests must not see it.
4. **Tests.** Put them under `src/`, never under `app/`.
5. **Checks.** Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and, for schema changes, `pnpm db:test`.
6. **Branch and pull request.** Follow [CONTRIBUTING.md](../CONTRIBUTING.md).

### Testing Strategy

| Layer | Tool | Command |
|-------|------|---------|
| Database | pgTAP | `pnpm db:test` |
| Edge Functions | Deno test | `deno test --allow-all --no-config supabase/functions` |
| `@sisig/api`, `@sisig/claude` | Jest with ts-jest | `pnpm -F @sisig/api test`, `pnpm -F @sisig/claude test` |
| `@sisig/ui`, `@sisig/mobile` | Jest with jest-expo and React Native Testing Library | `pnpm -F @sisig/ui test`, `pnpm -F @sisig/mobile test` |
| Types | TypeScript | `pnpm typecheck` |
| Linting | ESLint | `pnpm lint` |
| Formatting | Prettier | `pnpm format:check` |
| App bundle | `expo export` | see the CI step in [DEVOPS-02-CI.md](DEVOPS-02-CI.md) |

`pnpm test` runs every workspace's tests through Turborepo. The mobile and UI tests import `@sisig/*` from `dist/`, so build the packages first when you run a workspace's tests directly.

---

## Deployment Strategy

### Mobile App

1. **Local dev client.** `pnpm -F @sisig/mobile exec expo run:android` builds a debug app with a native project, installs it on the emulator or device, and starts Metro. `expo run:ios` does the same on iOS but needs Xcode, and has not been set up. Both commands generate `apps/mobile/android` and `apps/mobile/ios`. Those folders are local build output, git-ignored and not committed.
2. **Release builds.** Not configured. The app has no `build` script, and there is no `eas.json`. App Store and Play Store builds through EAS (Expo Application Services) are planned (DEVOPS-04).

### Database

Migrations apply when the local stack starts or resets (`pnpm db:start`, `pnpm db:reset`). The CI `database` job runs pgTAP tests and `pnpm db:lint` on every pull request. How changes reach the hosted project is described in [SUPABASE.md](SUPABASE.md).

### Environment Management

| Environment | Database | Used for |
|-------------|----------|----------|
| Local | `supabase start` (Docker) | Database work, pgTAP tests, type generation |
| Hosted dev project | Supabase cloud | Running the app on the Android emulator |

No staging or production environment is defined in this repository.

---

## Summary of Key Decisions

| Decision | Rationale | Trade-off |
|----------|-----------|-----------|
| RLS on every public table | Access control lives in the database | A missing policy means no access |
| Money in integer cents | No floating-point errors | Convert to dollars in the UI |
| Points change only through RPCs | One audited path for balance changes | Redeem waits on the LOY-03 RPC |
| Shared packages consumed from `dist/` | Metro, Jest and `tsc` read one built entry point | Build packages before starting Metro |
| Encrypted session, key in SecureStore | Tokens never sit in AsyncStorage as plaintext | More moving parts on sign-out |
| Purge on every `SIGNED_OUT` | A session that ends elsewhere also clears the device | Needs the in-flight guard to avoid a double purge |
| Persist only allowlisted query keys | No personal data in the unencrypted cache | New keys need a deliberate allowlist decision |
| Semantic tokens | Brand swaps without component changes | An extra layer of indirection |
| Expo Router file-based routes | Routes and deep links follow the file tree | Every file in `app/` becomes a route, tests included |
| Five-tab navigation with per-tab stacks | Fast access; each tab keeps its own history | Limited room for more top-level sections |
| Development build, not Expo Go | Native config and plugins are applied at build time | Each native change needs a new dev client build |
| Remote config is fail-open | A failed fetch or a bad value never locks customers out | A config the app cannot read cannot block an old version either |

---

## Next Steps

Planned work named in the code and docs:

- **AUTH-01 to AUTH-03:** the real welcome, login, sign-up, email verification and password reset screens.
- **AUTH-05:** member deletion and anonymisation (the ledger already allows it).
- **LOY-01, LOY-03, LOY-04:** RPCs that post points and handle redemptions. `useRedeemPoints` waits on LOY-03.
- **LOY-06:** client sign-off on loyalty rules; `loyalty_settings` values are placeholders until then.
- **ADM-01:** admin app framework. The admin team also builds the `app_config` toggles (PLAT-06). The proposed framework, hosting, PR previews and a draft permissions matrix are in [ADR 0001](adr/0001-admin-web-framework.md) (added in ADM-05).
- **PLAT-04:** Sentry setup, including `setConfigReporter` for remote-config problems.
- **DEVOPS-05:** OTA updates and `runtimeVersion`; switch `getInstalledVersion()` to `expo-application` then.
- **DEVOPS-04:** release builds through EAS.
- Client brand assets: the colours and logo files were added in DSGN-07 (see [BRAND-ASSETS.md](./BRAND-ASSETS.md)); licensed fonts are still pending. Swap the font values in `packages/ui/src/theme/brand.ts`, then rebuild.

---

## Related Documents

- [SUPABASE.md](SUPABASE.md): the Supabase guide (schema, migrations, RLS, Edge Functions).
- [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md): local setup and the Android emulator.
- [DEVOPS-02-CI.md](DEVOPS-02-CI.md): the CI pipeline.
- [supabase/README.md](../supabase/README.md) and [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md): database commands and conventions.
- [apps/mobile/README.md](../apps/mobile/README.md): the mobile app.
- [CONTRIBUTING.md](../CONTRIBUTING.md): branching, commits and pull requests.
- [CLAUDE_SKILLS.md](../CLAUDE_SKILLS.md) and [packages/claude/README.md](../packages/claude/README.md): the Claude package.

---

**Document maintained by:** Dev Team
**Last updated:** November 2026
