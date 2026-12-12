# ADR 0001: Admin web framework

| Field | Value |
| --- | --- |
| Status | **Proposed**. The owner accepts or rejects it; until then nothing is built on it. |
| Date | 2026-12-11 |
| Ticket | ADM-05. This file was added in ADM-05. |
| Decides for | ADM-01 (admin app scaffold) and the admin tickets after it |
| Decision log | The link from the decision log is added by PM-03, which creates the ADR index and template |

**Recommendation in one line:** build the admin app as a **Vite + React single-page app**
that renders `@sisig/ui` through react-native-web, uses `@sisig/api` as it is for password sign-in, and deploys as
static files to **Vercel** with a **Vercel preview deployment for every pull request**.

## 1. Context

### What the admin app has to do

The restaurant's staff, admins and owner manage the menu, rewards, content and settings
that the mobile app shows. The ADM-05 ticket lists what the admin app needs:

- sortable and filterable data tables (members, orders, points history, menu items)
- drag-and-drop ordering (menu categories and items, home banners)
- image crop and upload (menu photos, banners)
- a layout that works on a phone and a tablet, not only on a desktop
- reuse of `packages/ui` (Tamagui) and `packages/api`
- static hosting and a preview for every pull request
- a fast build, and a stack the team already knows

The data it will manage is already planned: the chain-wide menu (DATA-03), store settings
(DATA-09), CMS content such as FAQ, legal documents, pages and home banners (DATA-10),
remote-config toggles (PLAT-06), points adjustments (LOY-01) and user roles
(`set_user_role`).

### What the repo has today

Versions below are the ones installed in `node_modules/.pnpm`, not only the ranges in
`package.json`.

| Area | Fact | Where |
| --- | --- | --- |
| Admin app | A placeholder. Every script echoes a message; the only dependencies are `@sisig/config` and `typescript`. | `apps/admin/package.json` |
| Monorepo | pnpm 9 workspaces and Turborepo 2. `build` outputs already include `dist/**`; `dev`, `typecheck` and `test` depend on `^build`. | `package.json`, `pnpm-workspace.yaml`, `turbo.json` |
| Mobile app | Expo 51.0.39, expo-router 3.5.24, React Native 0.74.5, React 18.2.0. `app.json` has a `web` block with only a favicon: no `web.bundler` or `web.output`. | `apps/mobile/package.json`, `apps/mobile/app.json` |
| `@sisig/ui` | `@tamagui/core`, `@tamagui/font-inter` and `@tamagui/shorthands` at 1.144.4, `react-native` ~0.74.5. Built by `tsc` into `dist/`, which is what consumers import. | `packages/ui/package.json` |
| How `@sisig/ui` renders | The components are React Native components: 22 non-test files import from `react-native`, using `View`, `Text`, `TextInput`, `Pressable`, `Switch`, `ScrollView`, `KeyboardAvoidingView`, `ActivityIndicator`, `AccessibilityInfo`, `Platform` and `StyleSheet`. Tamagui supplies the config (`createTamagui`), `TamaguiProvider` and `Theme`, and `useTheme` inside `useAppColors()`, which feeds RN `StyleSheet`s. | `packages/ui/src/**`, `packages/ui/src/tamagui.config.ts`, `packages/ui/src/theme/hooks.ts` |
| Tamagui compiler | Not used. No `@tamagui/babel-plugin`, `@tamagui/vite-plugin` or other compiler package is installed; Tamagui runs at runtime only. | `packages/ui/babel.config.js`, `apps/mobile/babel.config.js`, `node_modules/.pnpm` |
| JSX in `dist/` | `packages/ui/tsconfig.json` sets `"jsx": "react-native"`, so `tsc` leaves JSX in the emitted `.js` files. Metro (through `babel-preset-expo`) compiles that; Vite and Next.js do not by default. | `packages/ui/tsconfig.json` |
| Safe area | `Screen` imports `SafeAreaView` from `react-native-safe-area-context`, a peer dependency of `@sisig/ui`. | `packages/ui/src/components/Screen.tsx`, `packages/ui/package.json` |
| react-native-web | **Not installed anywhere.** Only `babel-plugin-react-native-web` 0.19.13 is present, as a transitive dependency. Expo 51 pins `react-native-web` ~0.19.10 and `react-dom` 18.2.0. | `node_modules/.pnpm`, `expo/bundledNativeModules.json` |
| `@tamagui/web` | `@tamagui/core` 1.144.4 depends on `@tamagui/web` 1.144.4, whose peers are `react`, `react-dom` and `react-native`. | `node_modules/.pnpm/@tamagui+core@1.144.4*/node_modules/@tamagui/core/package.json`, `node_modules/.pnpm/@tamagui+web@1.144.4*/node_modules/@tamagui/web/package.json` |
| `@sisig/api` | supabase-js 2.118.0, TanStack Query 5.105.0, zod. No `react-native` imports. | `packages/api/package.json`, `packages/api/src/**` |
| Supabase client | `createSupabaseClient(storage, config)` needs an async `StorageAdapter`. It falls back to `process.env.SUPABASE_URL` and `process.env.SUPABASE_ANON_KEY` only when `config.url` or `config.anonKey` is missing. `detectSessionInUrl` is hard-coded to `false`; `config` has only `url` and `anonKey`. | `packages/api/src/client.ts` |
| `apiUrl()` | Reads `process.env.API_URL` when it is called (not when it is imported). | `packages/api/src/utils.ts` |
| Roles | `public.app_role` is `customer`, `staff`, `admin`, `owner`. `is_staff()`, `is_admin()` and `is_owner()` read the JWT `app_role` claim, so a demoted admin keeps write access until the token expires. | `docs/SUPABASE.md` ("Roles and the helper functions"), `docs/ARCHITECTURE.md` |
| Writes an admin UI could make today | `app_config` (admin and owner), the legacy `products` table (staff and up), and role changes through the `set_user_role` RPC (admin and owner). Menu, rewards, ledger and locations tables grant `select` only. No Storage buckets exist. | `supabase/migrations/` (see Appendix A) |
| Hosting plan | "Deploy to Vercel (admin)" is already the plan for DEVOPS-04. CI has no deploy job. There is one hosted Supabase dev project; staging and production do not exist yet (DEVOPS-01). | `docs/DEVOPS-02-CI.md`, `.github/workflows/ci.yml`, `docs/SUPABASE.md` |
| Tests | `@sisig/ui` and the mobile app use `jest-expo` 51 and `@testing-library/react-native` 12. | `packages/ui/package.json`, `apps/mobile/package.json` |

Two facts shape the whole decision:

1. **Every option needs react-native-web.** `@sisig/ui` renders React Native primitives,
   not Tamagui `styled()` views, so no web target can render it without react-native-web.
   Expo web does not save that dependency.
2. **The database is the security boundary.** RLS and the role helpers decide what each
   role can do. The admin app only hides controls a role cannot use, whichever framework
   is chosen. Auth and RLS therefore do not separate the options much.

## 2. Options

### A. Expo Router web target

A separate Expo app in `apps/admin` that builds for web only, with file-based routes like
the mobile app. (Adding admin screens to `apps/mobile` is ruled out: admin code would ship
inside the customer app.)

- **For:** the same toolchain as mobile (Metro, `babel-preset-expo`, Expo Router), so
  `@sisig/ui` from `dist/` compiles as it does on mobile. Tests can reuse `jest-expo`. The
  team already writes Expo Router routes.
- **Against:** the admin's hardest screens are web-shaped. The mature libraries for tables,
  drag-and-drop and image crop target the DOM, so they need `.web.tsx` files or wrappers
  around raw DOM elements inside an RN tree. The bundle carries the Expo Router and React
  Navigation runtime on top of react-native-web. Metro is slower than Vite for web
  development and builds (an upstream claim, see Appendix C).

### B. Vite + React SPA

A Vite app in `apps/admin` that aliases `react-native` to `react-native-web` and wraps the app
in `TamaguiProvider` with `tamaguiConfig` from `@sisig/ui`. TanStack Router for routes,
TanStack Query through `@sisig/api`, TanStack Table for tables, dnd-kit for drag-and-drop and
react-easy-crop for cropping.

- **For:** `@sisig/api` works unchanged for password sign-in, given the Supabase config explicitly.
  Direct access to the DOM ecosystem for tables, drag-and-drop and crop. Plain static output
  for Vercel. Vite's dev server and build are fast. TanStack Query is already used across
  the repo.
- **Against:** more web setup: the react-native-web alias, compiling the JSX in
  `@sisig/ui`'s `dist/`, a safe-area shim, and a web `StorageAdapter`. A second router
  (TanStack Router) sits next to Expo Router in the repo. Admin tests use Vitest, not
  `jest-expo`.

### C. Next.js

- **For:** a large ecosystem, and Vercel supports it natively.
- **Against:** the admin needs no server rendering, SEO or server components, since every
  page sits behind sign-in and reads Supabase directly. Its default deployment runs a server
  runtime. A static export (`output: 'export'`) avoids that, but still needs the same
  react-native-web and JSX work as B, plus build-time style collection for react-native-web
  and Tamagui, which is extra setup for no gain.

## 3. Scoring

Scores run from 1 (poor) to 5 (strong). Weights add up to 100. Each total is
Σ(weight × score) / 5, so the maximum is 100.

| Criterion | Weight | A: Expo web | B: Vite SPA | C: Next.js | Why |
| --- | ---: | ---: | ---: | ---: | --- |
| Code sharing (`@sisig/ui`, `@sisig/api`) | 15 | 5 | 4 | 3 | A compiles `@sisig/ui`'s `dist/` the same way mobile does. B needs the react-native-web alias plus JSX handling. C needs that plus `transpilePackages` and server-safe use. `@sisig/api` works in all three. |
| Auth and RLS | 10 | 4 | 4 | 4 | All three run supabase-js in the browser with RLS as the boundary. Each needs a web `StorageAdapter`. C could keep the session in httpOnly cookies, but only by running a server. |
| Deployment: static hosting and PR previews | 10 | 3 | 5 | 4 | B is a folder of static files on Vercel, with preview deployments built in. A can export static files the same way, but through Expo's web export, which is unverified here (Appendix C); the score rises to 4 or 5 if the prototype confirms it. C is native on Vercel but defaults to a server runtime; its static export drops some Next.js features. |
| Bundle size | 5 | 2 | 3 | 3 | All three ship react-native-web. A adds the Expo Router and React Navigation runtime. Admin users are a handful of staff on good connections, hence the low weight. |
| Dev velocity and build speed | 10 | 3 | 5 | 3 | Vite's dev server and build versus Metro web and the Next.js compiler. |
| Tamagui web support | 10 | 4 | 4 | 3 | `@tamagui/core` runs on the web through `@tamagui/web`. The kit uses Tamagui at runtime only, so no compiler is needed in A or B. C needs style collection at build or render time. |
| Testing | 5 | 4 | 4 | 3 | A can reuse `jest-expo`. B uses Vitest and Testing Library. C adds server-component testing concerns. |
| Tables, drag-and-drop, image crop | 15 | 2 | 5 | 5 | TanStack Table, dnd-kit and react-easy-crop are DOM libraries. In A they need `.web.tsx` files or raw DOM inside RN views. |
| Phone-friendly layout | 10 | 4 | 4 | 4 | `@sisig/ui`'s flexbox layouts and touch targets work in all three, and each can switch layouts at breakpoints. This row does not separate the options. |
| Team familiarity (assumption) | 10 | 4 | 3 | 3 | The team ships Expo Router and TanStack Query today (`apps/mobile`, `packages/api`). Vite and TanStack Router are new to the repo, and nobody's Vite or Next.js experience is recorded; this row is a judgement call. |
| **Weighted total** | **100** | **71** | **84** | **72** | |

**Sensitivity.** B stays ahead when the weights move against it (totals rescaled to 100):

- Doubling the weight of code sharing (30 instead of 15) gives A 74.8 and B 83.5.
- Dropping the tables, drag-and-drop and crop row entirely gives A 76.5 and B 81.2.

The decision would flip only if the prototype (Appendix B) showed that `@sisig/ui` cannot
render under react-native-web in Vite at a reasonable cost.

## 4. Decision (proposed)

**Use option B: a Vite + React single-page app in `apps/admin`.**

- **Rendering:** react-native-web (pinned to Expo 51's `~0.19.10`) with `react-dom` 18.2.0,
  and `TamaguiProvider` plus `tamaguiConfig` from `@sisig/ui`, so admin shares the mobile
  app's tokens, themes and components.
- **Data:** `@sisig/api`'s `createSupabaseClient`, called with an explicit `url` and `anonKey`
  from `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY`, plus
  `createQueryClient` and the existing query keys. Vite inlines every `VITE_*` value into the
  public bundle, which is fine for the anon key (public by design) but means no
  service-role key or other secret may ever be given a `VITE_` name.
- **Libraries:** TanStack Router, TanStack Table, dnd-kit and react-easy-crop.
- **Hosting target:** Vercel, serving the static build from `apps/admin/dist` with a rewrite of
  every path to `index.html`. Turborepo already caches `dist/**`. Which Vercel account and
  plan hosts it, and its cost, is for the owner to confirm (Appendix C).
- **PR previews:** Vercel's Git integration builds a preview deployment for every pull request
  and posts its URL on the PR. Previews point at the hosted Supabase dev project, never
  production: production Supabase variables are set only on Vercel's Production
  environment, so a preview build cannot see them (see Consequences, item 10).
- **Testing:** Vitest and Testing Library for admin code. `@sisig/ui` keeps its `jest-expo`
  tests.

ADM-01 builds the scaffold only after the owner accepts this ADR and the prototype passes.

## 5. Consequences

### What gets easier

- Tables, drag-and-drop ordering and image crop use mainstream DOM libraries with no
  native wrappers.
- Fast dev server and builds, and a static site that Vercel hosts and previews per PR.
- `@sisig/api` (client, error normalisation, query keys, mutations) is reused unchanged for
  password sign-in. Web password reset or magic links would need a new
  `createSupabaseClient` option for `detectSessionInUrl` (item 10).
- Admin and mobile look the same because they share one Tamagui config and one component kit.

### Work this creates (for ADM-01 and later tickets, not this PR)

1. **Add react-native-web and react-dom** to `apps/admin`, pinned to the Expo 51 versions,
   and alias `react-native` to `react-native-web` in the Vite config.
2. **Handle the JSX in `@sisig/ui`'s `dist/`.** Options, none tested yet: alias `@sisig/ui` to
   its `src` so the Vite React plugin compiles it; tell esbuild to load `.js` files from that
   package as JSX; or switch `packages/ui/tsconfig.json` to `"jsx": "react-jsx"`. The last
   one changes what mobile and Jest consume, so it needs its own check on mobile.
3. **Web `StorageAdapter`** for the Supabase session. Web storage holds the refresh token in
   plaintext where any injected script can read it, unlike mobile's encrypted session
   (`docs/ARCHITECTURE.md`). Default to `sessionStorage`, which ends the session when the
   tab closes and suits shared counter devices; purge on sign-out as mobile does; and ship a
   strict Content Security Policy with no third-party scripts, since this console can
   change roles and config.
4. **Pass Supabase config explicitly**, because `process` does not exist in a Vite browser
   build. If admin ever calls `apiUrl()`, define `process.env.API_URL` in the Vite config
   first.
5. **Safe-area shim:** wrap the app in `SafeAreaProvider` (react-native-safe-area-context has
   a web build) or alias it, so `Screen` renders.
6. **Keep `@sisig/ui` web-safe:** a component that imports a native-only module breaks admin.
   Once admin exists, its `typecheck` and `build` run in CI and catch this.
7. **Two routers** in the repo: Expo Router (mobile) and TanStack Router (admin). Route
   conventions and auth guards are not shared.
8. **Stale role claims:** `is_admin()` reads the token, so a demoted admin keeps write access
   until the token expires (`docs/ARCHITECTURE.md`, remote config). `supabase/config.toml`
   does not set `jwt_expiry`, so the local stack uses Supabase's default (one hour); confirm
   the hosted project's setting in the Supabase dashboard. Only RPCs that
   re-check `user_roles`, as `set_user_role` already does, close that window. Refreshing
   the session when the app regains focus helps an honest user see their new role sooner;
   it is not a security control.
9. **Backend writes do not exist yet.** Menu, rewards, ledger and locations grant `select`
   only, and there are no Storage buckets. Each admin feature needs its own RPCs or grants
   and policies first (Appendix A).
10. **Preview environment:** previews use the hosted Supabase dev project until a staging
    project exists (DEVOPS-01). Production Supabase variables are scoped to Vercel's
    Production environment only. Preview URLs can be reachable by anyone with the link, so
    turn on Vercel's Deployment Protection for previews (availability depends on the plan,
    see Appendix C). If password reset or magic links are used on web, the preview domains
    go on Supabase Auth's redirect allow-list, and `@sisig/api` needs a new
    `createSupabaseClient` option for `detectSessionInUrl`.

### If the owner chooses option A instead

These are the known gaps of Expo Router web for admin, and how to work around each:

| Gap | Mitigation |
| --- | --- |
| Sortable and filterable tables | TanStack Table is headless, so render its rows with RN `View`s, or put a DOM table in a `.web.tsx` file. Virtualise long lists with `FlatList`. |
| Drag-and-drop ordering | dnd-kit inside `.web.tsx` files, or "move up" and "move down" buttons as an accessible fallback that also works on touch. |
| Image crop and upload | react-easy-crop inside a `.web.tsx` file; upload with supabase-js Storage from a `File`/`Blob`. |
| Raw DOM inside RN views | Keep DOM-only code in leaf components behind `.web.tsx`, so the rest of the tree stays RN. |
| Static output and previews | Set `web.output` to `"single"` (or `"static"`) and `web.bundler` to `"metro"` in the admin `app.json`, run `expo export --platform web`, and deploy `dist/` to Vercel the same way as B. |
| Build speed and bundle size | Measure in the prototype. Accept them if they are within the team's tolerance. |

## Appendix A. Draft permissions matrix (for client confirmation, Q-A5-02)

This is a **draft for the client to confirm**. It changes no policy. Each "proposed" write
needs a migration, RPC or Storage policy in its own ticket.

### Enforced by the database today

| Action | staff | admin | owner | Source |
| --- | :---: | :---: | :---: | --- |
| View all profiles and roles | yes | yes | yes | `supabase/migrations/20261028000006_identity_hardening.sql` (`is_staff()`) |
| Change a user's role | no | sets anyone else to `customer` or `staff`, which includes demoting another admin or an owner who is not the last one | any role | `supabase/migrations/20261029130000_fix_set_user_role_regression.sql` (re-checks the caller in `user_roles`, not the token). Nobody changes their own role; the last owner cannot be demoted. |
| View all orders | yes | yes | yes | `supabase/migrations/20261106230039_staff_policies_use_role_helpers.sql` |
| Insert or update legacy `products` rows | yes | yes | yes | Same migration. No delete policy. |
| View all menu categories, items and modifiers | yes | yes | yes | `supabase/migrations/20261107051146_create_menu_categories.sql` to `20261107051155_create_menu_item_modifier_groups.sql` |
| Edit, reorder or hide the menu | no | no | no | Those tables grant `select` only |
| View rewards, redemptions, ledger and balances | yes | yes | yes | `supabase/migrations/20261106230044_create_points_ledger.sql` to `20261106230047_create_reward_redemptions.sql` |
| Edit rewards or adjust points | no | no | no | `select` only; a points-adjust RPC is planned in LOY-01 |
| Edit locations or loyalty settings | no | no | no | `select` only; changed by migration |
| Write `app_config` toggles | no | yes | yes | `supabase/migrations/20261107051755_create_app_config.sql`. Uses the token claim, so it can be stale. |
| Upload images | no | no | no | No Storage buckets or policies exist |

### Proposed, for the client to confirm

Each row is a question for the client: is this the right role for this action?

| Admin action | staff | admin | owner | Needs first |
| --- | :---: | :---: | :---: | --- |
| View orders, members and points history | yes | yes | yes | Exists |
| Mark a menu item available or sold out | yes | yes | yes | Menu write RPC (DATA-03 follow-up) |
| Create, edit, reorder and hide menu categories and items | no | yes | yes | Menu write RPCs |
| Upload and crop menu and banner images | no | yes | yes | Storage bucket and policies |
| Edit rewards | no | yes | yes | Rewards write RPC |
| Adjust a member's points (with a required reason) | no | yes | yes | LOY-01 adjust RPC |
| Edit CMS content: FAQ, pages, verses, home banners | no | yes | yes | DATA-10 |
| Publish a new version of a legal document | no | no | yes | DATA-10 |
| Edit store settings (hours, pickup lead time, links) | no | yes | yes | DATA-09 |
| Change `app_config` toggles (ordering, receipt scanning, forced update) | no | yes | yes | Exists |
| Grant or remove `staff` | no | yes | yes | Exists |
| Grant `admin` or `owner` | no | no | yes | Exists |
| Demote another admin, or an owner | no | today: yes, to `customer` or `staff` (not the last owner). Should it be owner only? | yes | Client decision; a change needs a `set_user_role` migration |
| Edit loyalty rules (earn rate, thresholds) | no | no | yes | LOY-06 sign-off |
| Edit locations | no | no | yes | Locations write RPC |
| Permanently delete content | no | no | yes | Per-table policies |

## Appendix B. Prototype (deferred)

The ticket asks for a throwaway prototype that proves the shared Tamagui setup and a
Supabase sign-in in the chosen target. It is **not in this PR**: ADM-05 was scoped as a
decision record only, with no scaffold in `apps/admin`. It should run before ADM-01 starts,
on a throwaway branch that is never merged. Timebox: half a day to one day.

**Build:**

- A Vite app with `react-native` aliased to `react-native-web` 0.19.x.
- `TamaguiProvider` and `Theme` with `tamaguiConfig` from `@sisig/ui`, rendering `Button` and
  `Text` in light and dark themes.
- `createSupabaseClient(sessionStorageAdapter, { url, anonKey })` with values from
  `import.meta.env`, then `signInWithPassword` against the local stack (`pnpm db:start`)
  with a test user, showing the decoded `app_role` claim.

**Pass criteria:**

1. The components render with no console errors.
2. Sign-in succeeds and shows the expected `app_role`.
3. `vite build` succeeds; record the gzip size of the bundle.
4. A Vercel preview URL serves the build.
5. Record which fix for the JSX in `dist/` worked, and whether `@tamagui/vite-plugin` was
   needed (the expectation is no, because the kit uses Tamagui at runtime only).

If a criterion fails at a cost the team will not accept, reopen this ADR.

## Appendix C. Claims not checked against installed packages

The repo facts in section 1 were checked against the installed packages. These statements
come from upstream documentation and experience, and the prototype or ADM-01 should
confirm them:

- Expo SDK 51 builds web with Metro, and expo-router 3.5 supports `web.output` values
  `"single"` and `"static"` for a static export.
- Metro web dev and build times are slower than Vite's for an app this size.
- The bundle size order (A larger than B) holds once react-native-web is in both.
- react-native-web 0.19 renders every React Native primitive `@sisig/ui` uses (`View`, `Text`,
  `TextInput`, `Pressable`, `Switch`, `ScrollView`, `KeyboardAvoidingView`,
  `ActivityIndicator`, `AccessibilityInfo`, `Platform`, `StyleSheet`).
- `@tamagui/core` 1.144 needs no compiler plugin for runtime-only use under Vite.
- react-native-safe-area-context's web build works without native setup.
- Vercel's Hobby plan is limited to non-commercial use, so a client admin app likely needs a
  paid team plan; Deployment Protection for previews depends on the plan.
- Vercel's Git integration creates a preview deployment per PR for a pnpm and Turborepo
  monorepo with `apps/admin` as the root directory.
- Current versions of TanStack Router, TanStack Table, dnd-kit and react-easy-crop support
  React 18.2.
