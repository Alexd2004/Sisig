# Supabase in Sisig

This guide explains how Supabase works in the Sisig Eh! rewards app: auth and roles,
row-level security, the schema, the loyalty data model, how migrations reach the hosted
dev project, generated types, Edge Functions and tests. It describes `main` after PR #19
(DATA-04). Work that is planned but not built is marked with its Jira key, for example
"planned, LOY-01".

Related documents:

- [supabase/README.md](../supabase/README.md): commands and quick reference for the
  `supabase/` folder.
- [supabase/CONVENTIONS.md](../supabase/CONVENTIONS.md): the rules every migration,
  policy, function and test must follow.
- [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md): running the app on an Android emulator and
  connecting it to the hosted dev project.
- [ARCHITECTURE.md](ARCHITECTURE.md): app architecture.
- [DEVOPS-02-CI.md](DEVOPS-02-CI.md): the CI jobs.

Why this file exists: PRs are squash merged. The squash commit keeps the PR title and the
commit messages, but not the PR description. Any rule or audit query that lived only in a
PR description is gone from `main`, so it belongs here or in the migration itself.

## Contents

- [What Supabase does for Sisig](#what-supabase-does-for-sisig)
- [Environments](#environments)
- [Identity and roles](#identity-and-roles)
- [Row-level security](#row-level-security)
- [Schema reference](#schema-reference)
- [Loyalty data model](#loyalty-data-model)
- [Remote config: `app_config`](#remote-config-app_config)
- [CMS content (DATA-10)](#cms-content-data-10)
- [Store settings, hours and favourites](#store-settings-hours-and-favourites)
- [Storage: public images](#storage-public-images)
- [Offers](#offers)
- [Rules for the LOY tickets](#rules-for-the-loy-tickets)
- [Migration lifecycle](#migration-lifecycle)
- [Working with the hosted dev project](#working-with-the-hosted-dev-project)
- [Generated types](#generated-types)
- [Edge Functions](#edge-functions)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Known issues](#known-issues)

## What Supabase does for Sisig

Supabase is a hosted Postgres database with services around it. Sisig uses these parts:

| Part | What Sisig uses it for | State on `main` |
| --- | --- | --- |
| **Auth** (Supabase's auth server, at `/auth/v1`) | Accounts, sessions, and access tokens (JWTs, signed JSON tokens) that carry an `app_role` claim | The app restores the session, refreshes tokens while in the foreground and purges the device on sign-out. The sign-in and sign-up screens are placeholders (planned, AUTH-01 to AUTH-03). |
| **Postgres** | Tables, constraints, triggers, functions and row-level security (RLS: per-row access rules enforced by the database) | 12 tables in `public`, one in `private`. Extensions `uuid-ossp`, `pg_cron`, `pgtap`, `pgcrypto` and `pg_net` are enabled. No `pg_cron` job exists yet. |
| **PostgREST** (at `/rest/v1`) | Turns the `public` schema into a REST API. supabase-js `from('table')` and `rpc('function')` call it. | `@sisig/api` has `useMenu`, `useProduct`, `useMenuCategories` (products), `useCreateOrder` (orders) and the points summary and history queries (LOY-02). No screen calls them yet. The app reads `app_config` on launch and foreground (PLAT-06). |
| **Edge Functions** (Deno, at `/functions/v1`) | Server-side code that needs a trusted runtime | One sample function, `whoami`. Not deployed anywhere. |
| **Realtime** | Live points balance (added in LOY-02) | `point_balances` is in the `supabase_realtime` publication; `subscribePointBalance` in `@sisig/api` listens to the member's own row. No screen mounts it yet (HOME-01). CI starts the stack without Realtime. |
| **Storage** (at `/storage/v1`) | Public menu and content images (added in DATA-11) | Two public buckets, `menu-images` and `content-images`, created by a migration; only admins and owners write. `uploadImage()` in `@sisig/api` uploads. See [Storage: public images](#storage-public-images). |
| **GraphQL** | Nothing yet | Enabled by `supabase/config.toml` but unused. |
| **Studio and the dashboard** | Browsing data and settings | Local Studio at `http://127.0.0.1:54323`; the Supabase dashboard for the hosted project. |

All client access goes through `createSupabaseClient` in `packages/api/src/client.ts`. The
mobile app creates its single client in `apps/mobile/src/lib/supabase.ts` with the public
URL and publishable key, and stores the session in encrypted storage.

```mermaid
flowchart LR
  subgraph Device
    App["Mobile app<br/>(Expo, apps/mobile)"]
    Api["@sisig/api<br/>createSupabaseClient"]
  end
  subgraph Project["Supabase project (local stack or hosted dev)"]
    Auth["Auth<br/>/auth/v1"]
    Rest["PostgREST<br/>/rest/v1"]
    Fn["Edge Functions<br/>/functions/v1"]
    subgraph PG["Postgres"]
      AuthUsers["auth.users"]
      Public["public schema<br/>tables with RLS"]
      Private["private schema<br/>token hook, job_runs"]
    end
  end
  Admin["Admin app<br/>(planned, ADM-01)"]
  Dev["Developer<br/>Supabase CLI"]
  App --> Api
  Api -->|"sign-in, refresh, sign-out"| Auth
  Api -->|"from() and rpc()"| Rest
  Api -.->|"not called yet"| Fn
  Auth --> AuthUsers
  AuthUsers -->|"sign-up trigger"| Public
  Auth -->|"access token hook"| Private
  Rest --> Public
  Fn -->|"verify token"| Auth
  Admin -.-> Api
  Dev -->|"db push, db query"| PG
```

The app talks to Supabase only through supabase-js. Auth writes `auth.users`, a trigger
creates the member's rows in `public`, and the token hook in `private` adds the role
claim. Dotted lines are not in use yet.

## Environments

There are two environments today: the local stack on a developer machine and one hosted
dev project. Staging and production do not exist yet (planned, DEVOPS-01).

| | Local stack | Hosted dev project |
| --- | --- | --- |
| What it is | Docker containers run by the Supabase CLI | Supabase cloud project "Sisig Eh", ref `dczjqhqpxbkikidtbntf`, Free plan, region us-east-1, created 2026-11-06 |
| Start or reach it | `pnpm db:start` (needs Docker) | Link once with `pnpm exec supabase link`, then use `--linked` commands |
| API URL (Auth, REST, Functions) | `http://127.0.0.1:54321` | `https://dczjqhqpxbkikidtbntf.supabase.co` |
| Database | `127.0.0.1:54322`, Postgres 15 (`[db] major_version = 15`) | Postgres 17, reached with `db push --linked` and `db query --linked` |
| Dashboard | Studio, `http://127.0.0.1:54323` | Supabase dashboard |
| Auth emails | Mailpit (a local mail catcher), `http://127.0.0.1:54324` | The project's Auth email settings in the dashboard |
| How the schema arrives | `pnpm db:start` on a new database, or `pnpm db:reset`, applies every migration | `pnpm exec supabase db push --linked` after a merge |
| Seed data (`supabase/seed.sql`) | Applied after the migrations | Loaded once. Later changes to `seed.sql` are not applied (see [Seed data](#seed-data-on-hosted-dev)). |
| Access token hook | Enabled by `[auth.hook.custom_access_token]` in `config.toml` | Must be enabled in the dashboard. Not confirmed yet. |
| Email confirmation before sign-in | Required (`enable_confirmations = true`) | Dashboard setting, not checked |
| Data | Disposable | Shared. Treat it as a shared environment: migrations applied there are never edited. |

`config.toml` sets no ports, so the local stack uses the CLI defaults shown above. The CI
`database` job prints the same ports.

History of the hosted dev project (observed on 2026-11-06):

1. It was first loaded from `main` with `supabase db push --include-seed`: the migrations up
   to `20261104180530` and the `seed.sql` of that time (the seven menu products).
2. The ten migrations from PR #19 were applied with `supabase db push --linked`, after a
   check that the legacy `users`, `loyalty_points` and `loyalty_transactions` tables held
   0 rows.
3. The placeholder store row was inserted by hand with `supabase db query --linked`.

### How the app chooses an environment

The mobile app reads two values from `apps/mobile/.env.local`. The file is gitignored. Never
commit it.

```bash
# apps/mobile/.env.local
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<the project's publishable key, sb_publishable_...>
```

- For hosted dev, use the project URL and the publishable key from the dashboard.
- For the local stack, use `http://127.0.0.1:54321` and the publishable key that
  `pnpm db:start` or `pnpm exec supabase status` prints. An Android emulator cannot reach
  the host's `127.0.0.1`; see [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md).
- Only the publishable (anon) key goes here. The secret or service-role key must never reach
  the app. CI's `secrets` job runs gitleaks over the whole repo, then greps `apps/` and
  `packages/` for one fixed string, the HS256 JWT header (the legacy key format), for
  `sb_secret_` keys (the prefix followed by 20 or more key characters) and for the name
  `SUPABASE_SERVICE_ROLE_KEY`. A key that reached a commit stays in history: rotate it.
- `apps/mobile/src/lib/supabase.ts` throws at launch if either value is missing.
- Expo inlines `EXPO_PUBLIC_*` values when it bundles the app, so restart the dev server
  after you change the file.

## Identity and roles

### Where identity lives

| Object | Owner | Contents |
| --- | --- | --- |
| `auth.users` | Supabase Auth | Credentials, email, confirmation state |
| `public.profiles` | Sisig | One row per user, same `id` as `auth.users`. Name, E.164 phone, birthday (month and day, no year), province, locale (`en-CA` or `fr-CA`), and `email`, a lower-cased copy of the auth email. |
| `public.user_roles` | Sisig | One row per user: `role`, `granted_by`, `granted_at`, `updated_at`. Kept apart from profiles so a role change never touches profile data. |

### Sign-up creates the profile and role

The trigger `on_auth_user_created` runs `public.handle_new_user()` after every insert into
`auth.users`. The function is `SECURITY DEFINER` (it runs as its owner, not as the caller)
and:

1. inserts `profiles (id, email)` with the email lower-cased;
2. inserts `user_roles (user_id, role)` with role `customer`.

Both inserts use `on conflict do nothing`. If the email is null, the profile insert fails
(`23502`) and the whole sign-up fails, so no `auth.users` row is left behind. Sign-up
metadata such as a first name is not copied into `profiles`.

The trigger `on_auth_email_changed` runs `public.sync_profile_email()` when
`auth.users.email` changes, and copies the new address, lower-cased, into `profiles.email`.

### Roles and the helper functions

The enum `public.app_role` has four labels. Each role includes the access of the ones
before it.

| Role | What it adds | `is_staff()` | `is_admin()` | `is_owner()` |
| --- | --- | --- | --- | --- |
| `customer` | Default for every sign-up. Own rows only. | false | false | false |
| `staff` | Reads every row that has a staff policy; inserts and updates products | true | false | false |
| `admin` | Can set `customer` or `staff` with `set_user_role` | true | true | false |
| `owner` | Can grant any role, including `admin` and `owner` | true | true | true |
| (no token, or no claim) | Anonymous request | false | false | false |

`public.is_staff()`, `public.is_admin()` and `public.is_owner()` read the `app_role`
claim from the request's JWT (`auth.jwt() ->> 'app_role'`). They do not read
`user_roles`. They return `false`, never NULL, when the claim is missing.

### The access token hook adds `app_role`

`private.custom_access_token_hook(event jsonb)` runs each time Auth issues or refreshes an
access token. It reads the user's role from `public.user_roles` and adds it as `app_role`
inside the event's `claims` object. A user without a `user_roles` row gets
`app_role: null`.

- `supabase_auth_admin` (the role Auth uses) has `USAGE` on `private` and may execute it.
  `anon` and `authenticated` cannot call it.
- It is `SECURITY DEFINER`, so it reads `user_roles` as its owner and RLS does not filter
  the read.
- `config.toml` registers it for the local stack only. `db push` does not configure Auth.
  On each hosted project, enable it in the dashboard: **Authentication → Hooks → Customize
  Access Token → `private.custom_access_token_hook`**.
- Without the hook, nobody gets an `app_role` claim, so every staff, admin and owner is
  treated as a customer by RLS. Whether the hook is enabled on hosted dev has not been
  confirmed. Check it before you test anything that needs staff access.

```mermaid
sequenceDiagram
  autonumber
  participant App as Mobile app (supabase-js)
  participant Auth as Supabase Auth
  participant DB as Postgres
  participant Hook as private.custom_access_token_hook
  participant Rest as PostgREST
  App->>Auth: Sign up with email and password
  Auth->>DB: insert into auth.users
  DB->>DB: on_auth_user_created runs handle_new_user()
  Note over DB: insert profiles (id, lower(email))<br/>insert user_roles (id, customer)
  Auth-->>App: User created, email confirmation pending (local config)
  App->>Auth: Sign in after confirming the email
  Auth->>Hook: event with user_id and claims
  Hook->>DB: select role from public.user_roles
  Hook-->>Auth: claims plus app_role
  Auth-->>App: Access token (JWT with app_role) and refresh token
  App->>Rest: Request with Authorization Bearer token
  Rest->>DB: set role authenticated and request.jwt.claims
  Note over DB: RLS policies call is_staff(),<br/>which reads app_role from the claims
  DB-->>Rest: Only the rows the policies allow
  Rest-->>App: JSON response
```

Sign-up runs the trigger once. Every sign-in and every token refresh runs the hook again,
so a role change reaches the token at the next refresh. The app screens for steps 1 and 5
are planned (AUTH-01 to AUTH-03); the database side exists today.

### Changing a role: `set_user_role`

Clients cannot write `user_roles`: `anon` has no privileges on it, `authenticated` has no
INSERT, UPDATE, DELETE or TRUNCATE privilege, and the table has no write policy. The only
client path is the RPC `public.set_user_role(p_user_id uuid, p_role app_role)`. It is
`SECURITY DEFINER`. `authenticated` may execute it; `anon` may not.

It checks the caller's role in the `user_roles` table, not in the JWT, so a demoted admin is
refused at once, even while their token still says `admin`. The checks run in this order:

| Check | Result when it fails |
| --- | --- |
| The caller has a `user_roles` row | `42501` "Caller has no role" |
| The caller is `admin` or `owner` | `42501` "Permission denied: insufficient role" |
| An admin is not granting `admin` or `owner` | `42501` "Admin cannot grant admin or owner role" |
| The caller is not changing their own role | `42501` "Cannot change your own role" |
| (locks every owner row with `FOR UPDATE`, so two demotions cannot run at once) | |
| The change does not remove the last owner | `42501` "Cannot demote the last remaining owner" |
| The target has a `user_roles` row | `P0002` "User not found" |

On success it sets `role`, `granted_by` (the caller), `granted_at` and `updated_at`.

What this means in practice:

- An **owner** can give any role, including `owner`, to anyone else, and can demote another
  owner while at least two owners exist.
- An **admin** can set `customer` or `staff` on anyone else. The function does not stop an
  admin from demoting another admin, or an owner who is not the last owner.
- **Staff** and **customers** cannot change roles.

```mermaid
flowchart TD
  A["Admin or owner calls<br/>rpc('set_user_role', ...)"] --> B{"Caller's role in user_roles<br/>(the table, not the JWT)"}
  B -->|"none, customer or staff"| X["Error 42501"]
  B -->|"admin or owner"| C{"Admin granting<br/>admin or owner?"}
  C -->|yes| X
  C -->|no| D{"Caller is the target?"}
  D -->|yes| X
  D -->|no| E["Lock all owner rows<br/>(FOR UPDATE)"]
  E --> F{"Would this remove<br/>the last owner?"}
  F -->|yes| X
  F -->|no| G["Update user_roles: role,<br/>granted_by, granted_at, updated_at"]
  G --> H{"Target row found?"}
  H -->|no| Y["Error P0002<br/>User not found"]
  H -->|yes| I["Committed"]
  I --> J["Target's next token refresh<br/>runs the access token hook"]
  J --> K["RLS sees the new app_role"]
```

`set_user_role` takes effect in the table at once. RLS policies see it only when the
target's token is refreshed, up to one token lifetime later. `config.toml` does not set
`jwt_expiry`, so the local stack uses the CLI default of one hour.

### The first owner

`set_user_role` needs an existing admin or owner, and no migration creates one. Set the
first owner once per environment with SQL run as the database owner. This is also how the
tests set up roles.

```bash
pnpm exec supabase db query --linked \
  "update public.user_roles set role = 'owner' where user_id = (select id from public.profiles where email = '<email>') returning user_id, role"
```

For the local stack, use `--local` instead of `--linked`. The user then signs out and back
in, so their next token carries `app_role: owner`. After that, use `set_user_role` for every
other change.

## Row-level security

### Principles

1. **Every `public` table has RLS enabled.** A table with RLS and no matching policy returns
   no rows and accepts no writes.
2. **Two gates.** Postgres checks table and column privileges (grants) first, then RLS
   policies. A request must pass both.
3. **Supabase grants a lot by default.** New `public` tables get full privileges for `anon`,
   `authenticated` and `service_role`. Migrations revoke what they do not want.
4. **Staff checks read the JWT.** Policies call `is_staff()`, which is fast and avoids
   policy recursion, but can be stale for one token lifetime. Writes that need a privilege
   re-check `user_roles` inside a `SECURITY DEFINER` function, as `set_user_role` does.
   The one exception is `app_config`, whose admin write policies trust the token alone
   (see item 6).
5. **Tables added by DATA-04 and DATA-18 are read-only for every API role.** No API role
   can write `locations`, `loyalty_settings`, `points_ledger`, `point_balances`, `rewards`
   or `reward_redemptions`. `authenticated` and `service_role` hold SELECT on all six.
   `anon` holds SELECT on `locations`, `loyalty_settings` and `rewards` only, and nothing
   on the other three. Writes are meant to go through `SECURITY DEFINER` RPCs (planned,
   LOY-01/03/04).
6. **`app_config` is written directly by admins, through RLS.** `authenticated` holds
   INSERT, UPDATE and DELETE on it, and RLS lets the write through only when
   `(select public.is_admin())` is true (admin or owner, read from the token). `anon` and
   `service_role` can only read it. Because the check reads the token, a demoted admin can
   write until their token expires; the table holds no personal data, and the app only
   accepts store and Uber Eats links on their official hosts, so this is accepted for now.
   See [Remote config](#remote-config-app_config).
   The five CMS content tables added in DATA-10 (`faq_items`, `legal_documents`, `verses`,
   `pages`, `home_banners`) follow the same rule, for the same reason: they hold no
   personal data. The exception is publishing a legal document, which cannot be undone:
   the `legal_documents` trigger re-checks `user_roles` when an API caller publishes, so
   a stale admin token can edit drafts but cannot publish. See
   [CMS content](#cms-content-data-10).
   `store_settings` (UPDATE only) and `store_closures` follow the same pattern (added in
   DATA-09); `favourites` is written by members, own rows only.
7. **`service_role` skips RLS but not grants.** It is the role behind the secret
   (service-role) key. It keeps default privileges on the older tables (`profiles`,
   `user_roles`, `products`, `orders`, `order_items`), so it can write them directly. On
   the six tables in item 5 and on `app_config` it can only read.
8. **Roles:** `anon` is a request with only the publishable key. `authenticated` is a
   request with a signed-in user's token. Both reach Postgres through PostgREST.

```mermaid
flowchart TD
  A["Client request<br/>(supabase-js)"] --> B{"PostgREST checks<br/>the Authorization token"}
  B -->|"expired or invalid"| Z["401, PGRST301"]
  B -->|"publishable key only"| C["role anon"]
  B -->|"valid user token"| D["role authenticated,<br/>claims in request.jwt.claims"]
  C --> E{"Grant for this table,<br/>column and command?"}
  D --> E
  D --> M["rpc() to a SECURITY DEFINER function"]
  M --> N["Runs as the owner: grants and RLS skipped.<br/>The function checks auth.uid() and user_roles."]
  E -->|no| F["Error 42501<br/>permission denied for table"]
  E -->|yes| G{"RLS policy for this<br/>command and role passes?"}
  G -->|"no, on SELECT, UPDATE or DELETE"| H["Row skipped<br/>(0 rows, no error)"]
  G -->|"no, on INSERT or WITH CHECK"| I["Error 42501<br/>new row violates row-level security policy"]
  G -->|yes| J["Constraints and triggers<br/>(checks, foreign keys, append-only)"]
  N --> J
  J -->|fail| K["Error 23514, 23503, 23505 or 23001"]
  J -->|pass| L["Rows returned or written"]
```

A request passes the grant check, then RLS, then constraints and triggers. A
`SECURITY DEFINER` function skips the first two gates, so it must check the caller itself.

### Policy patterns in use

| Pattern | Example | Used on |
| --- | --- | --- |
| Own rows | `(select auth.uid()) = user_id`; older policies use `auth.uid() = id` | `profiles`, `user_roles`, `orders`, `points_ledger`, `point_balances`, `reward_redemptions`, `legal_acceptances`, `favourites` (DATA-09: select, insert, delete) |
| Staff read everything | `(select public.is_staff())`; `profiles` and `user_roles` use `public.is_staff()` | All tables except `order_items`, `locations`, `loyalty_settings`, `app_config`, the six DATA-10 CMS tables (staff are treated like members there), and (DATA-09) `store_settings`, `store_closures` and `favourites` |
| Public read | `to anon, authenticated using (true)` | `locations`, `loyalty_settings`, `app_config`, `store_settings` (`anon` limited by column grants), `store_closures` |
| Admin write | `to authenticated` with `using` and `with check ((select public.is_admin()))` | `app_config`; the five DATA-10 CMS tables; `store_settings` (UPDATE only), `store_closures` (DATA-09) |
| Admins read drafts | `for select to authenticated using ((select public.is_admin()))`, next to a filtered public read | The five DATA-10 CMS tables (added in DATA-10) |
| Public read with a filter | `is_available = true`; active, not archived and inside the date window; published (and, for legal documents, in effect) | `products`, `rewards`; DATA-10: `faq_items`, `legal_documents`, `verses`, `pages`, `home_banners` |
| Through the parent row | `exists (select 1 from public.orders where id = order_items.order_id and user_id = auth.uid())` | `order_items` |
| Own insert | `with check (auth.uid() = user_id)` | `orders`; `legal_acceptances` (also requires a published document; added in DATA-10) |
| No write policy | Writes only through a `SECURITY DEFINER` function | `user_roles` and the six DATA-04/DATA-18 tables |

Wrapping a function in `(select ...)` makes Postgres evaluate it once per statement instead
of once per row. The newer policies do this.

### Who can read and write each table

"Member" means a signed-in user acting on their own rows, whatever their role. "Staff" means
`is_staff()` is true: staff, admin or owner, according to the token.

| Table | anon reads | Member reads | Staff reads | Client writes allowed today | Intended write path |
| --- | --- | --- | --- | --- | --- |
| `profiles` | nothing | own row | all | UPDATE of own row, only `first_name`, `last_name`, `phone_e164`, `birthday_month`, `birthday_day`, `province`, `locale` | Sign-up trigger creates the row; email trigger keeps `email` in sync; `birthday_locked_at` is server-owned (no writer yet) |
| `user_roles` | nothing (no grants) | own row | all | none | `set_user_role` RPC; sign-up trigger inserts `customer` |
| `products` | available rows | available rows | all | staff INSERT and UPDATE; no DELETE policy | Staff through PostgREST |
| `orders` | nothing | own orders | all | member INSERT of own order, with any `status`, `total_amount` and `points_earned` (only non-negative checks apply); no UPDATE or DELETE policy | Not settled (planned, DATA-06) |
| `order_items` | nothing | items of own orders | items of own orders only (no staff policy) | none: no INSERT policy | Not settled (planned, DATA-06) |
| `locations` | all | all | all | none (SELECT only) | Migrations; admin RPCs later |
| `loyalty_settings` | all | all | all | none (SELECT only) | A new migration per version (planned, LOY-06) |
| `points_ledger` | nothing (no grants) | own entries | all | none (SELECT only) | `SECURITY DEFINER` RPCs (planned, LOY-01/03/04) |
| `point_balances` | nothing (no grants) | own row | all | none (SELECT only) | Same RPCs, in the same transaction as the ledger insert |
| `rewards` | live rewards | live rewards | all | none (SELECT only) | Migrations or admin RPCs (planned, ADM work) |
| `reward_redemptions` | nothing (no grants) | own redemptions | all | none (SELECT only) | Redemption RPC (planned, LOY-03) |
| `app_config` | all | all | all | INSERT, UPDATE and DELETE by admins and owners only (`is_admin()`); members and staff are refused by RLS, `anon` by grants | SQL in the dashboard for now ([runbook](runbooks/remote-config.md)); admin toggles later (admin team) |
| `faq_items`, `pages` | published rows | published rows | published rows (admins and owners: all) | INSERT, UPDATE and DELETE by admins and owners only (`is_admin()`) | CMS (planned, CMS-04). Added in DATA-10 |
| `verses` | active rows | active rows | active rows (admins and owners: all) | Same as `faq_items` | CMS (planned, CMS-04). Added in DATA-10 |
| `home_banners` | published rows inside `starts_at`/`ends_at` | same | same (admins and owners: all) | Same as `faq_items` | CMS (planned, CMS-04). Added in DATA-10 |
| `legal_documents` | published versions in effect | same | same (admins and owners: all, drafts and scheduled included) | Admins and owners: INSERT, and UPDATE or DELETE of drafts only (a trigger refuses changes to published rows, 23001) | CMS (planned, CMS-04). Added in DATA-10 |
| `legal_acceptances` | nothing (no grants) | own rows | own rows (admins and owners: all) | Member INSERT of own row, only `user_id`, `legal_document_id`, `app_version`, for a published document; no UPDATE or DELETE grant | The app at sign-up (AUTH-01) and on re-acceptance. Added in DATA-10 |
| `store_settings` (DATA-09) | the `store_public` columns only | all | all | UPDATE by admins and owners only; no INSERT or DELETE for any role (singleton) | SQL for now; A5 admin later |
| `store_closures` (DATA-09) | all | all | all | INSERT, UPDATE and DELETE by admins and owners only | SQL for now; A5 admin later |
| `favourites` (DATA-09) | nothing (no grants) | own rows | own rows only (no staff policy) | member INSERT and DELETE of own rows; no UPDATE | The app, directly |
| `offers` | live offers | live offers | all | INSERT and UPDATE of the editable columns by admins and owners only (`is_admin()`); no `claimed_count`, no DELETE | Admin offer editor (CMS-03) through PostgREST. Added in DATA-05 |
| `offer_claims` | nothing (no grants) | own claims | all | none (SELECT only) | `claim_offer` RPC; redemption RPCs later (OFFR). Added in DATA-05 |

### Functions in `public` and `private`

| Function | Runs as | Who may execute | Purpose |
| --- | --- | --- | --- |
| `public.is_staff()`, `is_admin()`, `is_owner()` | definer | any role (execute not revoked) | Read the `app_role` claim |
| `public.set_user_role(p_user_id, p_role)` | definer | `authenticated` (not `anon`) | Change a role (rules above) |
| `public.current_loyalty_settings(p_at)` | invoker (the caller) | `anon`, `authenticated`, `service_role` | Loyalty rules in effect at a time |
| `public.get_my_points_summary()` | invoker | `authenticated` | The caller's balance, next reward, eligible rewards and expiring points (added in LOY-02) |
| `public.list_my_points_history(p_cursor_created_at, p_cursor_id, p_limit)` | definer, filtered to `auth.uid()` | `authenticated` | The caller's points history, keyset-paginated (added in LOY-02) |
| `private.post_points(...)` | definer | no API role (owner and other definer functions only) | The only write path to `points_ledger` and `point_balances` (added in LOY-01) |
| `public.orphaned_storage_objects(p_older_than)` | definer | `service_role` only | Unreferenced public images, for the DATA-15 cleanup (added in DATA-11) |
| `public.handle_new_user()`, `public.sync_profile_email()` | definer | triggers on `auth.users` | Sign-up and email sync |
| `private.custom_access_token_hook(event)` | definer | `supabase_auth_admin` | Add `app_role` to tokens |
| `private.enforce_points_ledger_append_only()` | invoker | trigger on `points_ledger` | Block updates and deletes |
| `public.current_legal_document(p_doc_type, p_locale, p_at)` | invoker | `anon`, `authenticated`, `service_role` | Legal document version in effect at a time (DATA-10) |
| `public.list_users_missing_legal_acceptance(p_doc_type, p_at)` | definer | `authenticated`; refuses non-admins after re-checking `user_roles` | Members who have not accepted the current version (DATA-10) |
| `public.random_active_verse()` | invoker | `anon`, `authenticated`, `service_role` | Weighted random active verse for the loading screen (DATA-10) |
| `private.enforce_legal_documents_immutable()` | invoker | trigger on `legal_documents` | Stamp `published_at` on publish; block changes to published rows (DATA-10) |
| `public.is_store_open(p_at)`, `public.next_open_at(p_at)` (DATA-09) | invoker | `anon`, `authenticated`, `service_role` | Is the ordering store open; when it next opens |
| `public.list_favourites()` (DATA-09) | invoker | `authenticated`, `service_role` | The caller's favourites without archived items |
| `private.is_valid_weekly_hours(p_hours)` (DATA-09) | invoker | none (used by the `locations_hours_valid` check) | Validate the hours JSON shape |
| `public.claim_offer(p_offer_id, p_idempotency_key)` | definer | `authenticated` (not `anon` or `service_role`) | Claim an offer after server-side eligibility checks (DATA-05) |
| `private.offer_config_errors(type, config)`, `private.offer_audience_params_errors(audience, params)` and their per-type helpers | invoker | the offers trigger only | Pure validators returning error keys (DATA-05) |
| `private.enforce_offer_rules()` | definer | trigger on `offers` | Material-field lock, config validation, `claimed_count` start, `updated_at` (DATA-05) |
| `private.enforce_offer_claim_limits()` | definer | trigger on `offer_claims` | Per-member limit, total cap, `claimed_count` (DATA-05) |

Every function sets `search_path = ''` and schema-qualifies what it touches. The generated
types list the functions clients can call: the three helpers, `set_user_role`,
`current_loyalty_settings`, `get_my_points_summary` and `list_my_points_history` (and the
DATA-13 sample `raise_sample_error`), (added in DATA-10) `current_legal_document`,
`list_users_missing_legal_acceptance` and `random_active_verse`, and (DATA-09)
`is_store_open`, `next_open_at` and `list_favourites`, and (DATA-05) `claim_offer`.

## Schema reference

```mermaid
erDiagram
  auth_users ||--|| profiles : "id"
  profiles ||--|| user_roles : "user_id"
  profiles |o--o{ user_roles : "granted_by"
  profiles ||--o{ orders : "user_id, cascade"
  orders ||--o{ order_items : "order_id, cascade"
  products ||--o{ order_items : "product_id"
  profiles |o--o{ points_ledger : "user_id, set null"
  locations |o--o{ points_ledger : "location_id"
  locations |o--o| store_settings : "location_id, restrict"
  locations ||--o{ store_closures : "location_id, cascade"
  profiles ||--o{ favourites : "user_id, cascade"
  loyalty_settings |o--o{ points_ledger : "settings_version_id"
  points_ledger |o--o| points_ledger : "reversal_of"
  profiles ||--o| point_balances : "user_id, cascade"
  products |o--o{ rewards : "menu_item_id"
  rewards ||--o{ reward_redemptions : "reward_id"
  points_ledger ||--o{ reward_redemptions : "ledger_entry_id"
  profiles |o--o{ reward_redemptions : "user_id and fulfilled_by, set null"
  orders |o--o{ reward_redemptions : "order_id, set null"
  profiles ||--o{ legal_acceptances : "user_id, cascade"
  legal_documents ||--o{ legal_acceptances : "legal_document_id, restrict"
  legal_documents |o--o{ legal_documents : "supersedes_id, restrict"

  auth_users {
    uuid id PK
    text email
  }
  profiles {
    uuid id PK "same as auth.users.id"
    text email "lower-cased copy"
    text phone_e164
    smallint birthday_month
    smallint birthday_day
    text locale "en-CA or fr-CA"
  }
  user_roles {
    uuid user_id PK
    app_role role
    uuid granted_by FK
  }
  products {
    uuid id PK
    text name
    text category
    integer price "cents"
    boolean is_available
  }
  orders {
    uuid id PK
    uuid user_id FK
    integer total_amount "cents"
    integer points_earned
    order_status status
  }
  order_items {
    uuid id PK
    uuid order_id FK
    uuid product_id FK
    integer quantity
    integer unit_price "cents"
  }
  locations {
    uuid id PK
    text name
    text timezone
    pos_type pos_type
    boolean ordering_enabled
  }
  loyalty_settings {
    uuid id PK
    timestamptz effective_from UK
    boolean is_placeholder
    numeric points_per_dollar
  }
  points_ledger {
    uuid id PK
    uuid user_id FK
    uuid location_id FK
    integer delta
    points_source_type source_type
    text idempotency_key
    uuid reversal_of FK
  }
  point_balances {
    uuid user_id PK
    integer balance
    integer lifetime_earned
    integer lifetime_redeemed
  }
  rewards {
    uuid id PK
    text name
    integer point_cost
    boolean is_active
    uuid menu_item_id FK
  }
  reward_redemptions {
    uuid id PK
    uuid user_id FK
    uuid reward_id FK
    uuid ledger_entry_id FK
    text code
    redemption_status status
  }
  app_config {
    text key PK "snake_case"
    jsonb value
    text description
    timestamptz updated_at
  }
  legal_documents {
    uuid id PK
    legal_document_type doc_type
    text locale
    integer version
    timestamptz effective_at
    timestamptz published_at "NULL = draft"
    uuid supersedes_id FK
  }
  legal_acceptances {
    uuid id PK
    uuid user_id FK
    uuid legal_document_id FK
    timestamptz accepted_at
    text app_version
  }
```

The current `public` schema and its link to `auth.users`. Labels name the foreign key
column and its delete action. `app_config` stands alone: it has no foreign keys. The
DATA-10 content tables `faq_items`, `verses`, `pages` and `home_banners` have no foreign
keys either and are not drawn.
`private.job_runs` has no foreign keys and is not shown.

### Tables

| Table | Purpose | Notable rules | Added by |
| --- | --- | --- | --- |
| `profiles` | Member details | E.164 phone check; birthday month and day both set or both null, and the day must exist in the month (29 February allowed); unique lower-cased email | DATA-02 |
| `user_roles` | One role per member | Default `customer`; clients write it only through the sign-up trigger and `set_user_role` (`service_role` keeps default write privileges) | DATA-02 |
| `products` | Menu items | `price` in cents, `price >= 0` | DATA-01 |
| `orders` | Customer orders | `user_id` references `profiles` (on delete cascade); `total_amount >= 0`, `points_earned >= 0` | DATA-01, DATA-04 |
| `order_items` | Order lines | `quantity > 0`, `unit_price >= 0`, deleted with the order | DATA-01 |
| `locations` | Stores | E.164 phone; `timezone` defaults to `America/Edmonton`; `hours` as JSON in the store's time zone, shape checked by `locations_hours_valid` (`NOT VALID`, DATA-09); ordering off by default | DATA-18 (slim) |
| `loyalty_settings` | Versioned programme rules | Unique `effective_from`; one `-infinity` placeholder baseline | DATA-04 |
| `points_ledger` | Every change to a member's points | Append-only; see below | DATA-04 |
| `point_balances` | One chain-wide balance per member | All three counters `>= 0`; no location column | DATA-04 |
| `rewards` | Reward catalogue | `point_cost > 0`; visible to everyone only while active, not archived and inside `starts_at`/`ends_at` | DATA-04 |
| `reward_redemptions` | Issued reward codes | Code unique among issued redemptions; `points_spent > 0` | DATA-04 |
| `app_config` | Remote config: kill switches, update gate, links | One row per `key` (snake_case check `app_config_key_format`); `value` is JSON; ten fail-open baseline rows | PLAT-06 |
| `faq_items` | FAQ entries | `answer_md` Markdown only; locale `en-CA` or `fr-CA`; draft until `is_published` | DATA-10 |
| `legal_documents` | Versioned legal documents | Unique (`doc_type`, `locale`, `version`); publishing needs `effective_at`; published rows immutable (trigger, 23001) | DATA-10 |
| `legal_acceptances` | Which version each member accepted | Unique (`user_id`, `legal_document_id`); deleted with the member; `app_version` is `x.y.z` | DATA-10 |
| `verses` | Loading-screen verses | `weight` 1 to 1000; `translation_code` and `licence_note` required | DATA-10 |
| `pages` | Static pages by slug | Slug lowercase kebab-case, unique per locale; `body_md` Markdown only | DATA-10 |
| `home_banners` | Home tab banners | `deep_link` allow-list; `starts_at < ends_at`; label and link both set or both null | DATA-10 |
| `store_settings` | Store settings singleton | `id = 1` only; contact email, social links, pickup slot length, orders per slot; `location_id` is the ordering store | DATA-09 |
| `store_closures` | Holidays and private events | All day or a time range on one local date; deleted with the location | DATA-09 |
| `favourites` | Member favourite menu items | Primary key `(user_id, menu_item_id)`; deleted with the profile | DATA-09 |
| `offers` | Offers members claim | `config` validated per `offer_type`; window, limit and cap checks; `offer_type` and `config` locked once claimed; see [Offers](#offers) | DATA-05 |
| `offer_claims` | Members' claims of offers | Unique `redemption_code`; `(user_id, idempotency_key)` unique; limits and cap enforced by a trigger | DATA-05 |
| `private.job_runs` | Log for scheduled jobs | Status `running`, `success` or `error`; no job writes it yet | DATA-01 |

The money and points checks on `products`, `orders` and `order_items` were added
`NOT VALID`: Postgres checks new and updated rows, but not rows that existed before.
A later migration will validate them (see [Audit queries](#audit-queries-for-the-open-not-valid-checks)).

Only `offers` has a trigger that maintains `updated_at` (DATA-05). Elsewhere `set_user_role`
sets it on `user_roles`, and other tables leave it to the writer. The DATA-10 tables follow
the same rule: set it in the UPDATE.

### Enums

| Enum | Labels |
| --- | --- |
| `app_role` | `customer`, `staff`, `admin`, `owner` |
| `order_status` | `pending`, `confirmed`, `preparing`, `ready`, `completed`, `cancelled` |
| `pos_type` | `square`, `toast` |
| `loyalty_rounding_mode` | `down`, `nearest`, `up` |
| `loyalty_earn_base` | `pre_tax_subtotal`, `post_tax_total` |
| `loyalty_expiry_policy` | `none`, `inactivity` |
| `points_source_type` | `pos_purchase`, `qr_counter`, `receipt`, `admin_adjust`, `reward_redeem`, `redemption_refund`, `offer_bonus`, `expiry`, `reversal`, `signup_bonus` |
| `redemption_status` | `issued`, `fulfilled`, `cancelled`, `expired` |
| `redemption_channel` | `counter`, `pickup` (also `offers.redeemable_channels` and `offer_claims.redeemed_channel`) |
| `legal_document_type` | `privacy_policy`, `terms_of_service`, `loyalty_terms`, `contest_rules` (DATA-10) |
| `offer_type` | `percent_off`, `amount_off`, `free_item`, `bogo`, `bonus_points` (DATA-05) |
| `offer_audience` | `all`, `new_members`, `birthday_month`, `inactive` (DATA-05) |
| `offer_claim_status` | `claimed`, `redeemed`, `expired`, `void` (DATA-05) |

### Removed objects

PR #19 dropped the legacy `public.users` table, the `public.user_role` enum, and the
`public.loyalty_points` and `public.loyalty_transactions` tables. The loyalty tables were
dropped by product-owner decision, without migrating their rows. The `users` rows were not
migrated either; roles are granted again with `set_user_role`. The old migrations stay in
`supabase/migrations/` as history.

## Loyalty data model

DATA-04 added the loyalty tables, constraints, indexes, read policies and grants. LOY-01
added the posting engine, `private.post_points` ([below](#posting-points-private-post_points)),
and LOY-02 the member read API ([below](#member-points-api-summary-history-and-live-updates)).
Redemption and reversal logic is planned for LOY-03 and LOY-09, as `SECURITY DEFINER` RPCs
that post through `post_points`. Until then, `useRedeemPoints` in
`packages/api/src/mutations.ts` throws on purpose.

### Posting points: `private.post_points`

Added in LOY-01. Every earn, spend and adjustment goes through this one function. It writes
one ledger row and updates the balance in the same transaction.

```sql
private.post_points(
  p_user_id, p_delta, p_source_type, p_source_id, p_idempotency_key,
  p_reason => null, p_metadata => '{}', p_actor => null, p_allow_negative => false,
  p_location_id => null, p_reversal_of => null, p_event_at => null  -- null means now()
) returns public.points_ledger
```

- **Who calls it.** Only other `SECURITY DEFINER` functions (LOY-03/04/07/08/09/10/12,
  OFFR-03). `private` is not exposed through PostgREST and EXECUTE is revoked from `public`,
  `anon`, `authenticated` and `service_role`, so a client gets PGRST202 (function not found)
  and SQL as an API role gets 42501. An Edge Function that awards points will call a
  purpose-specific public wrapper granted to `service_role` only, which computes the
  points on the server. A generic wrapper would let anyone holding the service key mint
  points. Call it with named arguments.
- **Idempotency.** Keyed on `(source_type, idempotency_key)`. The same key with the same
  payload (user, delta, `source_id`, `location_id`, `reversal_of`) returns the original row
  and leaves the balance alone, so a retry after a timeout is safe. The same key with a
  different payload raises `IDEMPOTENCY_CONFLICT` (SS009). Its context holds only
  `source_type`, so the error never reveals another member's row. Two members racing on
  one key get one success and one `IDEMPOTENCY_CONFLICT`, never a raw `23505`. Do not use
  the error code to detect a reused key, though: while another member's posting with the
  key is still in flight, a spend that would overdraw raises `INSUFFICIENT_POINTS` first.
- **Signs.** Earn types (`pos_purchase`, `qr_counter`, `receipt`, `offer_bonus`,
  `signup_bonus`) and `redemption_refund` must be positive; `reward_redeem` and `expiry`
  negative; `admin_adjust` and `reversal` either. Mismatches, a zero or out-of-range delta
  (beyond ±1,000,000), a blank key, a key, `source_id`, `reason` or `metadata` that
  contains the user id, an
  in-store source without a location, or `reversal_of` on the wrong source raise `22023`.
  An unknown member, or reversing an entry that is not the member's, raises `P0002`.
- **Retries after a change.** Validation runs before the replay lookup, so a retry after
  the actor lost their role or the member was deleted fails (42501 or P0002) even though
  the original posting stands.
- **Actors.** `p_actor` is stored in `created_by` and must hold `staff`, `admin` or `owner`
  in `user_roles` (re-checked in SQL, `42501` otherwise). `admin_adjust` requires it. That
  is the only role check: the calling RPC decides which roles may run which action (for
  example whether staff may adjust their own balance).
- **Negative balances.** A posting that would take the balance below 0 raises
  `INSUFFICIENT_POINTS` (SS001) and writes nothing. With `p_allow_negative` it raises
  `NEGATIVE_BALANCE` (SS013) instead. Whether reversals may push a balance below zero is an
  open owner decision (Q-A2-04), so the `balance >= 0` check from DATA-04 stays. When it is
  decided, one migration relaxes the check and changes that branch.
- **Settings.** Earn rows store the `loyalty_settings` version in effect at `p_event_at`
  (default now) in `settings_version_id`; other rows store NULL. `post_points` does not
  compute points from the settings. Callers do (LOY-04/06), from server-side data only.
- **Counters.** Earn types add to `lifetime_earned`. `reward_redeem` adds to
  `lifetime_redeemed` and `redemption_refund` takes it back, not below 0. `admin_adjust`,
  `reversal` and `expiry` change only the balance. `last_activity_at` moves on every
  posting except `expiry`, so an expiry does not restart an inactivity clock.
- **Lock ordering.** `post_points` locks the member's `point_balances` row first
  (`SELECT ... FOR UPDATE`, creating the row on first use). Concurrent postings for one
  member queue there, so the balance always equals the sum of the ledger deltas.
  `created_at` is `clock_timestamp()` taken after the lock, so a member's entries are
  stamped in commit order (which keeps history pagination stable). A
  function that also locks redemption or claim rows takes the balance lock first (by
  calling `post_points` first, or by locking the balance row itself), then those rows.
  The opposite order can deadlock.
- **Reversals.** A reversal must point at one of the same member's entries, and an entry
  can be reversed once (`23505` on `points_ledger_reversal_of_key`). Size and sign rules
  for reversals belong to LOY-09.

### `points_ledger`: append-only

Each change to a member's points is one row. Rows are never updated or deleted. A mistake
is fixed by adding a new row.

| Column | Meaning |
| --- | --- |
| `user_id` | The member. Becomes NULL when the member is deleted. |
| `location_id` | Store where the points were earned. Required for in-store sources. |
| `delta` | Points added (positive) or removed (negative). Never 0; between -1,000,000 and 1,000,000. |
| `source_type`, `source_id` | What caused the entry, and the id of that record (POS transaction, receipt, offer). |
| `idempotency_key` | Unique per `source_type`. Stops the same event being posted twice. |
| `reversal_of` | For `reversal` rows only: the entry being reversed. |
| `reason`, `metadata` | Free text and JSON. No personal data. |
| `settings_version_id` | The `loyalty_settings` version used. |
| `created_by` | Staff or admin actor, set only for their actions. No foreign key, so the row outlives the actor. |

Sources fall into two groups:

- **In-store**, `location_id` required: `pos_purchase`, `qr_counter`, `receipt`.
- **Chain-level**, `location_id` optional: `signup_bonus`, `offer_bonus`, `expiry`,
  `admin_adjust`, `reward_redeem`, `redemption_refund`, `reversal`.

The index on `(user_id, created_at desc, id desc)` serves member history, newest first,
with a stable order for keyset pagination (paging by the last row seen).

The trigger `points_ledger_append_only` runs `private.enforce_points_ledger_append_only()`
before every UPDATE or DELETE and raises `23001` ("points_ledger is append-only: UPDATE is
not allowed"), whoever runs the statement, the table owner `postgres` included. The API
roles hold at most SELECT (`authenticated` and `service_role` hold SELECT, `anon` nothing),
so they fail earlier with `42501`.
TRUNCATE is revoked from the API roles because it skips row triggers. The table owner can
still truncate.

### Idempotency keys and reversals

- `unique (source_type, idempotency_key)` on `points_ledger`: a second insert with the same
  key and source type fails with `23505`. The same key string under another source type is
  allowed.
- `unique (user_id, idempotency_key)` on `reward_redemptions`: a retried redemption request
  cannot issue twice.
- A `reversal` row must set `reversal_of`, and only a `reversal` row may set it.
- `unique (reversal_of)`: an entry can be reversed at most once.
- The database does not check that a reversal's `delta` cancels the original, or that each
  source type has the right sign. Those rules belong to the RPCs (planned, LOY-01/03/04).

### Member deletion and anonymisation

Deleting a member (planned, AUTH-05) deletes the `auth.users` row. Nothing in the app does
this yet; the tests do it directly. The foreign keys then decide what happens to each table.

```mermaid
flowchart TD
  A["Delete auth.users row<br/>(planned, AUTH-05)"] --> B["profiles row deleted<br/>(on delete cascade)"]
  B --> C["user_roles row deleted"]
  B --> D["point_balances row deleted"]
  B --> E["orders deleted"]
  E --> F["order_items deleted"]
  E --> G["reward_redemptions.order_id<br/>set to NULL"]
  B --> H["reward_redemptions.user_id and<br/>fulfilled_by set to NULL"]
  B --> I["points_ledger.user_id<br/>set to NULL by the foreign key"]
  I --> J{"Append-only trigger: only user_id changed,<br/>the profile is gone, and the update<br/>comes from the foreign key action?"}
  J -->|yes| K["Ledger row kept,<br/>anonymised"]
  J -->|no| L["Error 23001,<br/>the whole delete rolls back"]
  B --> M["user_roles.granted_by has no<br/>ON DELETE action"]
  M --> N["Error 23503 if this member<br/>granted anyone a role"]
```

A member's balance, role and orders are deleted. Their ledger entries and redemptions are
kept with `user_id` set to NULL. The `granted_by` branch is a known gap that AUTH-05 must
handle.

The trigger lets an update through only when all of these hold:

1. it is an UPDATE that changes `user_id` from a value to NULL;
2. every other column is unchanged;
3. the profile `user_id` pointed at no longer exists;
4. it runs inside a trigger (`pg_trigger_depth() > 1`), as a foreign key action does.

A direct `update ... set user_id = null` fails, and so does a trigger that clears `user_id`
while the profile still exists.

Anonymisation clears only `user_id`. Any member identifier stored elsewhere in the row
(email, phone, user id inside a key) would survive. That is why the column comments on
`source_id`, `idempotency_key`, `reason` and `metadata` forbid personal data.

### `point_balances`

One row per member, chain-wide: points earned at one store can be spent at another.
`balance`, `lifetime_earned` and `lifetime_redeemed` are all `>= 0`. `post_points` (LOY-01)
maintains the row from the ledger; no trigger does. No row is created at sign-up: the first
posting creates it. `get_my_points_summary` reports zeros for a member with no row.

### Member points API: summary, history and live updates

Added in LOY-02.

- **`public.get_my_points_summary()`** returns one row for the caller: `balance`,
  `lifetime_earned`, `lifetime_redeemed`, `last_activity_at`, the next reward
  (`next_reward_id`, `next_reward_name`, `next_reward_point_cost`, `points_to_next_reward`),
  `eligible_rewards_count`, and `points_expiring` / `points_expiring_at`.
  - The next reward is the cheapest live reward that costs more than the balance (ties by
    `sort_order`, then id). It is NULL when the balance covers every live reward.
  - A live reward is active, not archived, inside its window and not out of stock
    (`stock` NULL or above 0). Staff get the same answer as members.
  - Points show as expiring only when the settings in effect use the `inactivity` policy
    with `inactivity_months`: the whole balance, at `last_activity_at` plus those months.
    Nothing is hard-coded; the values come from `loyalty_settings` (LOY-06). The date can
    be in the past until an expiry job posts the expiry (LOY-10/12); HOME-01 should handle
    that.
  - Security invoker: it reads the caller's own balance through RLS.
- **`public.list_my_points_history(p_cursor_created_at, p_cursor_id, p_limit)`** returns the
  caller's entries newest first, ordered by `(created_at desc, id desc)`.
  - First page: both cursor arguments NULL. Next page: the last row's `created_at` (the exact
    string received) and `id`. A row that arrives between fetches sorts before the cursor,
    so pages never repeat or skip earlier rows: `post_points` stamps `created_at` in commit
    order for each member.
  - `p_limit` is 1 to 50 (default 20). A limit outside that range or a half-set cursor
    raises `22023`.
  - Each row has `label_key` (`points.history.<source_type>`), `location_name`, the reward
    and redemption for `reward_redeem` rows, `reversal_of` and `reversed_by`. It never
    returns `source_id`, `reason`, `metadata` or `created_by`. Offer, order and receipt
    summaries come with their tables (OFFR, DATA-06, DATA-07), which replace the function.
  - Security definer so archived reward names still show; the filter on `auth.uid()` is the
    access check. `idx_reward_redemptions_ledger_entry_id` serves the reward join.
- **Grants.** Both functions are executable by `authenticated` only (revoked from `public`,
  `anon` and `service_role`); `anon` gets 42501.
- **Live updates.** `point_balances` is in the `supabase_realtime` publication. Realtime
  checks RLS for INSERT and UPDATE events, so a member receives only their own row (staff
  may receive every row, as they may read every row). DELETE events are neither
  RLS-checked nor filterable and carry the primary key, `user_id`; a balance row is deleted
  only with its member, so a subscriber asking for DELETE events could learn a deleted
  account's id. The app asks for INSERT and UPDATE only. Moving to a private broadcast
  channel is a follow-up for AUTH-05 (see [Known issues](#known-issues)). In `@sisig/api`,
  `subscribePointBalance(client, userId, onChange)` listens to that row and
  `invalidatePoints(queryClient)` marks the summary and history stale. In the app,
  `usePointBalanceLiveUpdates` (`apps/mobile/src/hooks/`) combines them and also refetches
  when the app returns to the foreground. HOME-01 mounts it.

### `rewards`

A reward costs `point_cost` points (`> 0`). Everyone sees a reward while `is_active` is true,
`archived_at` is null and now is inside the optional `starts_at`/`ends_at` window. Staff see
every reward. `is_active` defaults to false. `stock` and `per_user_limit` are stored but not
enforced; the redemption RPC will enforce them (planned, LOY-03). `menu_item_id` optionally
links the reward to the product it gives away.

### `reward_redemptions`: one-time codes

A redemption is issued with a short `code` that staff look up at the counter or at pickup.
It spends points through exactly one ledger entry (`ledger_entry_id`, required).

- `status` is `issued`, `fulfilled`, `cancelled` or `expired`. The database adds no state
  rules; LOY-03 will.
- A partial unique index makes `code` unique among `issued` rows only. Once a redemption is
  fulfilled, cancelled or expired, its code can be issued again. A separate index serves
  code lookups.
- `expires_at` is required. Nothing moves an expired code to `expired` automatically.
- `channel` is `counter` or `pickup`. `order_id` links a pickup redemption to its order.
- `order_id` and `fulfilled_by` are indexed because every member deletion follows them.

### `loyalty_settings` and `current_loyalty_settings(at)`

Each row is one version of the programme rules. A version is in effect from its
`effective_from` (inclusive) until the next version starts. A new version is added by a new
migration; rows are not edited. Nothing in the database blocks an edit by the table owner,
so this is a convention.

The baseline row starts at `-infinity`, so every timestamp has a version. Its values are
placeholders until the client signs off the rules (planned, LOY-06). `is_placeholder` is
true and the label starts with `PLACEHOLDER`. The migration inserts it, so it exists on
every environment, hosted dev included.

| Setting | Baseline (placeholder) value |
| --- | --- |
| `points_per_dollar`, `rounding_mode`, `earn_base` | 1, `down`, `pre_tax_subtotal` |
| `min_spend_cents` | 0 |
| `daily_points_cap` | 200 |
| `max_points_per_transaction`, `daily_receipt_claims_cap` | none |
| `purchase_age_limit_days` | 14 |
| `signup_bonus_points` | 25 |
| `expiry_policy`, `inactivity_months`, `expiry_warning_days` | `none`, none, empty |
| `redemption_code_ttl_minutes` | 15 |
| `multipliers` | `{}` |

`public.current_loyalty_settings(p_at timestamptz default now())` returns the version with
the latest `effective_from` at or before `p_at`. The unique `effective_from` and the
baseline mean exactly one row comes back for every non-null time. The function is `STRICT`,
so a NULL argument returns NULL. It runs as the caller, and `anon`, `authenticated` and
`service_role` may call it.

```mermaid
timeline
    title loyalty_settings versions (T1 and T2 are examples)
    section On main today
        -infinity : Baseline version with placeholder values
    section Planned, LOY-06
        T1 : Signed-off version, added as a new row by a new migration
        T2 : Any later change, again a new row
```

`current_loyalty_settings(at)` returns the baseline for any `at` before T1, the T1 version
for T1 up to (not including) T2, and the T2 version from T2 on.

PostgREST sends the baseline's `effective_from` as the string `"-infinity"`. The generated
type is `string`, and `new Date("-infinity")` is an invalid date. Clients must handle that
value explicitly.

### The placeholder location

DATA-18 was done "slim": Sisig has one store, so there is one `locations` row.

- Locally, `supabase/seed.sql` inserts `PLACEHOLDER Sisig Edmonton` (id
  `10ca7100-0000-4000-8000-000000000001`, Edmonton coordinates, `America/Edmonton`, empty
  hours, ordering off). The seed comment says not to add a second store.
- DATA-09: the seed also points `store_settings.location_id` at this store. On hosted dev
  the `create_store_settings` migration links it, because it is the only location.
- On hosted dev the same row was inserted by hand, because the seed is not re-run there.
- Real store data comes from the client.
- Deferred until a second store exists: per-location staff RLS (DATA-18 AC4) and
  per-location settings with a chain fallback (DATA-18 AC5). `location_id` on orders and
  receipts belongs to DATA-06 and DATA-07.

## Remote config: `app_config`

PLAT-06 added `public.app_config` so the restaurant can switch off ordering or receipt
scanning and force outdated apps to update without shipping a build. The app side is in
[ARCHITECTURE.md](ARCHITECTURE.md#plat-06-remote-config-and-forced-update). The procedure
for changing values is in the [remote config runbook](runbooks/remote-config.md).

- **Shape.** One row per setting: `key` (primary key, snake_case), `value` (`jsonb`, not
  null), `description` (not null, shown in Studio) and `updated_at`. No trigger maintains
  `updated_at`, so every UPDATE sets it.
- **Open key set.** The table does not restrict which keys exist, so a newer app can read a
  key that older apps ignore. The app validates every known key with zod and falls back to
  its bundled default when a value is malformed. It ignores unknown keys. Both cases are
  reported.
- **Baseline in the migration, not `seed.sql`.** Every environment needs the rows, and
  [CONVENTIONS.md](../supabase/CONVENTIONS.md#migrations) puts such data in a migration.
  The values are fail-open and match the defaults bundled in the app.
- **Access.** Everyone, `anon` included, can read it: the app needs it before sign-in.
  Only admins and owners can write it through the API, through RLS with
  `(select public.is_admin())`. `service_role` can only read.
- **Stale role claim.** `is_admin()` reads the token, so an admin who was demoted keeps
  write access until their token expires (up to one token lifetime). The table holds no
  personal data, so this is accepted. The dashboard SQL editor runs as `postgres` and does
  not depend on the token.

| Key | JSON type | Baseline | Effect in the app |
| --- | --- | --- | --- |
| `ordering_enabled` | boolean | `true` | `false` hides the Order tab's menu and checkout and shows the paused message |
| `ordering_paused_message` | string (1 to 280 characters) or null | `null` | Message while ordering is off; null uses the app's default text |
| `receipt_scan_enabled` | boolean | `true` | Kill switch for receipt scanning; read by `useFeature('receiptScan')`. No receipt-scan screen exists yet. |
| `uber_eats_url` | https link on `ubereats.com` or null | `null` | Validated and available to screens; no screen shows it yet |
| `min_supported_version_ios` | `"x.y.z"` | `"0.0.0"` | iOS installs below it get the blocking update screen |
| `min_supported_version_android` | `"x.y.z"` | `"0.0.0"` | Android installs below it get the blocking update screen |
| `recommended_version` | `"x.y.z"` | `"0.0.0"` | Installs below it get a dismissible banner on Home, at most once a day |
| `store_url_ios` | https link on `apps.apple.com` or null | `null` | Link on the update screen and banner. Without it, iOS is never blocked |
| `store_url_android` | https link on `play.google.com` or null | Google Play listing for `com.sisig.mobile` | Same, for Android |
| `announcement_message` | string (1 to 280 characters) or null | `null` | Banner on the Home tab |

`public.locations` also has `ordering_enabled` and `uber_eats_url` (DATA-18). The app reads
neither today. `app_config.ordering_enabled` is the chain-wide kill switch. How it combines
with a per-store setting is for DATA-06 to decide.

## CMS content (DATA-10)

Added in DATA-10. Six tables hold the content that the CMS (CMS-04) edits and the app reads:
FAQ and pages for the More tab (MORE-04), banners for Home (HOME-01), verses for the loading
screen (THEME-03) and the legal documents members accept. Nothing in the app reads them yet.

- **Access.** Everyone, `anon` included, reads published content only. Admins and owners
  (`(select public.is_admin())`, from the token) also read drafts and write through the
  API, as for `app_config`. Staff are treated like members.
- **What "published" means per table.** `faq_items` and `pages`: `is_published`.
  `verses`: `is_active`. `home_banners`: `is_published` and
  `starts_at <= now() < ends_at` (`ends_at` NULL = no end). `legal_documents`:
  `published_at` set and `effective_at <= now()`, so a version scheduled for later stays
  hidden from members until it takes effect.
- **Markdown only.** `faq_items.answer_md`, `legal_documents.body_md` and `pages.body_md`
  reject raw HTML with a check: no `<` directly followed by a letter, `!`, `/` or `?`
  (tags, closing tags, comments), and no Markdown link to `javascript:`, `vbscript:`,
  `data:` or `file:` (inline or reference-style, any case; encoded or escaped forms can
  still get through). `a < b` and `<3` are fine;
  Markdown autolinks (`<https://...>`) are not, so write `[text](url)`. This is defence in
  depth: the app's and the admin's Markdown renderers must still turn HTML off and allow
  only `https`, `sisig`, `mailto` and `tel` links. Other text columns are plain text.
- **Locales.** `faq_items`, `pages` and `legal_documents` have `locale` (`en-CA` or
  `fr-CA`, as on `profiles`). `verses` and `home_banners` have none (not in the ticket).
- **Images.** `pages.hero_image_path` and `home_banners.image_path` are plain text paths.
  The storage buckets and path rules come with DATA-11; nothing validates the paths yet.
- **`updated_at`.** No trigger maintains it on these tables (same as `app_config`): set it
  in the UPDATE.

### Legal documents and acceptances

```mermaid
flowchart LR
  D["Draft<br/>published_at NULL<br/>editable, deletable"] -->|"admin sets published_at<br/>(trigger stamps now())"| P["Published<br/>immutable: UPDATE and DELETE<br/>raise 23001"]
  P -->|"effective_at reached"| C["current_legal_document()<br/>returns it"]
  C --> A["Member inserts a<br/>legal_acceptances row"]
```

1. **Versions.** One row per (`doc_type`, `locale`, `version`). A change is a new row with
   the next version number; `supersedes_id` can point at the version it replaces.
2. **Publishing.** An admin sets `published_at` (any value; the trigger replaces it with
   the server time) and must have set `effective_at`, which cannot be before the server's
   `now()` (23514; to publish at once, CMS-04 sends a time slightly in the future),
   so publishing never rewrites which version was in effect earlier. Through the API the
   trigger also re-checks that the caller is admin or owner in `user_roles` (42501), since
   the RLS policies read a possibly stale token. From then on every UPDATE and DELETE of
   the row is refused with 23001, `legal_documents is immutable once published: ...`, for
   every role including `postgres` (a superuser can still disable triggers). TRUNCATE is
   revoked from the API roles. A scheduled version published by mistake cannot be
   withdrawn: publish a higher version with the same `effective_at` (on a tie the higher
   version is current).
3. **Current version.** `public.current_legal_document(type, locale, at default now())`
   returns the published version with the latest `effective_at <= at` (highest `version`
   on a tie), or a row of NULLs. It runs as the caller, so for members a future `at` still
   returns today's version. Publishing a new version with `effective_at` in the future
   schedules it: it becomes current at that instant.
4. **Acceptance.** The app inserts `{user_id, legal_document_id, app_version}` into
   `legal_acceptances` (`accepted_at` is the server time and cannot be sent). RLS requires
   `user_id = auth.uid()` and a published document the member can see. Accepting the same
   version twice fails with 23505 (`legal_acceptances_user_id_legal_document_id_key`):
   treat that as already accepted. Rows cannot be changed or deleted through the API, and
   they are deleted with the member's profile (whether consent records must outlive the
   account is an open owner decision; the alternative is `set null`). Only the signed-in
   member can write the row, so AUTH-01 records acceptance once a session exists; a
   server-side writer would need a new migration. `app_version` must be plain `x.y.z`.
5. **Who must accept again.** `public.list_users_missing_legal_acceptance(type default
   'terms_of_service', at default now())` returns `user_id`, `locale`, `legal_document_id`
   and `version` for every member who has not accepted the version currently required:
   the current version in their profile locale, or the current `en-CA` version when their
   locale has none. Admins and owners only; the role is re-checked in `user_roles`, so a
   forged or stale `app_role` claim is refused (42501). It returns ids, no contact details.

No DATA-13 domain code was added: the failures are integrity and permission errors with
standard SQLSTATEs (23001, 23505, 23514, 42501).
The CMS (CMS-04) maps them to messages.

### Home banner deep links

`home_banners.deep_link` must match one of these, or the insert fails with 23514
(`home_banners_deep_link_allowed`):

| Pattern | Target |
| --- | --- |
| `sisig://rewards` | Rewards tab |
| `sisig://item/<uuid>` | Menu item (`app/item/[id]`) |
| `sisig://offers/<uuid>` | Offer (the route arrives with the offers screens) |
| `https://ubereats.com/...` or `https://www.ubereats.com/...` | Uber Eats store page |

UUIDs are lowercase. The host must be followed by `/` or the end, so look-alike hosts and
`user@host` tricks are rejected, as are `http`, query strings and fragments. `cta_label`
and `deep_link` are both set or both NULL. Adding a route or host takes a new migration.

### Verses

`public.random_active_verse()` picks one active verse, weighted by `weight` (1 to 1000):
a verse with weight 10 is shown ten times as often as one with weight 1. The translation
and its licence are still to be confirmed by the client, so `translation_code` and
`licence_note` are required on every row and the seed holds only a PLACEHOLDER verse
marked "translation TBD".

### Seed

`supabase/seed.sql` adds PLACEHOLDER rows (ids `cc000000-...`) for local development:
three published FAQ items, one unpublished draft per legal document type (version 1,
`en-CA`), one active verse marked "translation TBD", and the `about` and `contact` pages
plus a draft `kurt` slug. None of it is real content.

## Store settings, hours and favourites

Added in DATA-09. DATA-09 lists the store's operational settings. Most already existed, so
DATA-09 adds only what was missing and does not copy columns:

| Ticket field | Where it lives |
| --- | --- |
| Display name, address, phone, timezone | `locations.name`, `address`, `phone_e164`, `timezone` (DATA-18) |
| Weekly hours (several ranges per weekday) | `locations.hours` (DATA-18), shape checked by `locations_hours_valid` (DATA-09) |
| Pickup lead time | `locations.pickup_lead_time_minutes` (DATA-18) |
| Uber Eats URL, ordering kill switch | `app_config.uber_eats_url` and `app_config.ordering_enabled` (PLAT-06), which the app reads; `locations` has unread copies |
| Minimum app versions | `app_config.min_supported_version_ios` / `_android` (PLAT-06) |
| Contact email, social links, pickup slot length, orders per slot | `store_settings` (DATA-09) |
| Closures | `store_closures` (DATA-09) |

The ticket's `America/Toronto` default time zone is pending Q-A2-01. `locations.timezone`
still defaults to `America/Edmonton`; DATA-09 does not change it. Per-location settings with
a chain fallback stay deferred (DATA-18 AC5).

### `store_settings`: the singleton

- Exactly one row: `id` is always 1 (`store_settings_id_singleton`), the migration inserts
  the row, and no API role may INSERT or DELETE.
- `location_id` is the store the app orders from. `is_store_open` and `next_open_at` read
  its hours and closures. When it is NULL the store counts as closed. Locally the seed sets
  it to the placeholder store; on hosted dev the migration links the single location.
- `contact_email` (format check), `social_links` (object of name to `https://` URL; only the
  scheme is checked, not the host, unlike the official-host check the app applies to
  `app_config` links),
  `pickup_slot_minutes` (5 to 240, default 15), `max_orders_per_slot` (NULL = no cap, owner
  to confirm).
- Everyone reads it; only admins update it (`is_admin()`, through RLS, like `app_config`).
  `anon` has column-level SELECT on only `location_id`, `contact_email`, `social_links` and
  `pickup_slot_minutes`, so `anon` reads it through `store_public` and gets 42501 on
  `select *`.

### `store_public`: the public view

One row: the singleton joined to its location. Columns: `location_id`, `name`, `address`,
`latitude`, `longitude`, `timezone`, `phone_e164`, `contact_email`, `social_links`, `hours`,
`pickup_lead_time_minutes`, `pickup_slot_minutes`. It runs as the caller
(`security_invoker = true`), so the grants above apply. It leaves out
`max_orders_per_slot`, the POS identifiers, and `ordering_enabled` and `uber_eats_url`
(read those from `app_config`). `public.locations` itself stays fully readable by `anon`,
as DATA-18 set it up.

### Hours, closures and `is_store_open`

`locations.hours` shape: `{"mon":[{"open":"HH:MM","close":"HH:MM"}], ...}` with keys `mon`
to `sun`. A missing day is closed. A range whose `close` is before its `open` runs past
midnight (`"close":"00:00"` means until midnight). Overlapping ranges combine. The check
`locations_hours_valid` calls `private.is_valid_weekly_hours` and was added `NOT VALID`.

`store_closures` rows belong to a location and a local date: all day, or a time range
`[starts_at, ends_at)` on that date (no overnight closures; use two rows). Everyone reads
them; admins insert, update and delete them through RLS.

`public.is_store_open(p_at timestamptz default now())`, in the store's local time:

- A range belongs to the business date of its weekday key and covers `[open, close)`, plus a
  day when it runs overnight. The open time counts as open, the close time as closed.
- An all-day closure on date D cancels every range that starts on D, including the part
  after midnight. Saturday night's after-midnight hours still run on a closed Sunday
  (business-day rule; owner to confirm).
- A time-range closure blocks that clock window on its date.
- Daylight saving time: the instant is converted to local clock time first, so the skipped
  spring hour never occurs and the repeated autumn hour counts as open both times when it
  is inside a range. Note: the time zone data in Postgres keeps `America/Edmonton` on UTC-6
  all year from November 2026 (Alberta's permanent daylight time), so an Edmonton store has
  no DST change. The DST tests use `America/Toronto`.
- It does not read `ordering_enabled`. ORD-02 combines it with the kill switches and raises
  `STORE_CLOSED` (SS011).

`public.next_open_at(p_at timestamptz default now())` returns `p_at` when the store is open,
otherwise the next instant `is_store_open` is true within 90 local days, otherwise NULL.

Both run as the caller and `anon` may call them. To change hours or add a closure before the
admin screens exist (SQL editor):

```sql
update public.locations
set hours = '{"mon":[{"open":"11:00","close":"21:00"}],"fri":[{"open":"11:00","close":"01:00"}]}',
    updated_at = now()
where id = (select location_id from public.store_settings);

insert into public.store_closures (location_id, closure_date, reason)
values ((select location_id from public.store_settings), '2027-12-25', 'Christmas Day');
```

### Favourites

`public.favourites` has one row per member and menu item (primary key
`(user_id, menu_item_id)`), with `created_at`. `user_id` defaults to `auth.uid()`.

- Members read, add and remove only their own rows, writing the table directly. There is
  no UPDATE. Staff and admins get no policy: favourites are personal data.
- Adding twice is idempotent with `on conflict do nothing`. In supabase-js:
  `upsert({ menu_item_id }, { onConflict: 'user_id,menu_item_id', ignoreDuplicates: true })`.
- Rows are deleted with the member's profile, and with the menu item if it is ever hard
  deleted. Archiving an item keeps the rows.
- `public.list_favourites()` returns the caller's `menu_item_id` and `created_at`, newest
  first, without archived items and without items in hidden or archived categories.
  Sold-out items stay in the list. Read the item details from `menu_public`.
## Storage: public images

Added in DATA-11. Menu items, categories, rewards and CMS content show images that anyone
may see. They live in two public buckets. Private receipt images are a separate private
bucket (DATA-07).

| Bucket | Folders | Used by |
| --- | --- | --- |
| `menu-images` | `items/<item_id>/`, `categories/<category_id>/` | `menu_items.image_path`, `menu_categories.image_path` |
| `content-images` | `rewards/<reward_id>/`, `banners/<banner_id>/`, `pages/<page_id or slug>/` | `rewards.image_path`; `home_banners.image_path` and `pages.hero_image_path` from DATA-10 |

### Buckets and limits

- Created by `20261212223438_create_public_image_buckets.sql`, not by
  `[storage.buckets.*]` in `supabase/config.toml`. The CLI creates config.toml buckets only on
  the local stack (through storage-api at `supabase start` or `db reset`), so they would never
  reach the hosted projects. The migration creates the same buckets everywhere it runs.
- Each bucket allows at most **2 MB** per object (`file_size_limit = 2097152`) and only
  **`image/jpeg`, `image/png` and `image/webp`** (`allowed_mime_types`). storage-api enforces
  both on every upload, whoever sends it. It answers HTTP 400 with the real status in the
  body: `statusCode "413"` (`Payload too large`) or `"415"` (`invalid_mime_type`).
  `uploadImage()` maps these to `IMAGE_TOO_LARGE` and `IMAGE_TYPE_NOT_ALLOWED`.
- Checked against the local storage-api: a 3 MB upload got 413, an `image/gif` upload got
  415, and member, `anon` and wrong-path uploads got 403.

### Who can read and write

| Policy on `storage.objects` | Command | Rule |
| --- | --- | --- |
| `Public images: admins can view` | SELECT, `to authenticated` | Either bucket, and `(select public.is_admin())` |
| `Public images: admins can upload` | INSERT, `to authenticated` | `is_admin()` and the name matches the path convention for that bucket |
| `Public images: admins can update` | UPDATE, `to authenticated` | Either bucket and `is_admin()`; the new name must still match the convention |
| `Public images: admins can delete` | DELETE, `to authenticated` | Either bucket and `is_admin()` |

- **Reading needs no policy.** A public bucket serves `/storage/v1/object/public/<bucket>/<name>`
  to anyone, without a token and without RLS. There is deliberately no SELECT policy for
  `anon` or members, because it would only let them list every object name. storage-api
  reads the row when an admin deletes or replaces an object, so admins have one.
- **Writing is admins and owners only.** `is_admin()` reads the `app_role` claim, as the
  `app_config` write policies do. A demoted admin keeps write access until the token
  expires. Members, staff and `anon` have no write policy, so RLS refuses them (403 from
  storage-api).
- **Policy names start with `Public images:`** so they stay unique on `storage.objects`, which
  other buckets (DATA-07) will share. `supabase/tests/database/18_image_storage.sql`
  checks them with `policy_cmd_is` and `policy_roles_are`, not `policies_are`, for the same
  reason.

### Path convention and caching

```
<bucket>/<folder>/<entity id>/<sha256 of the encoded bytes>.<webp|jpg|png>        full image, at most 1200 px
<bucket>/<folder>/<entity id>/<sha256 of the encoded bytes>.thumb.<webp|jpg|png>  list thumbnail, at most 400 px
```

- Rows store the **bucket-qualified path** in their image column, for example
  `menu-images/items/0b9c...ab/3f1e...9c.webp`. They never store a full URL, because the URL
  depends on the environment. `imageUrls(client, imagePath)` in `@sisig/api` builds the public
  URLs.
- The entity id is the row's id (a lowercase UUID) or a lowercase slug. A CMS form that
  creates a row generates its id (`crypto.randomUUID()`) before uploading.
- The upload and update policies enforce the folder list, the 64-character lowercase hex name
  and the extension. `packages/api/src/images/image-paths.ts` repeats the same rules. If you
  change one, change the other.
- **A name only ever holds one image.** The name is the hash of the bytes, and
  `uploadImage()` uploads with `Cache-Control: max-age=31536000` (one year). To replace an
  image, upload the new file and save the new path on the row. The new bytes get a new URL,
  so neither a device cache nor the CDN can serve the old file in its place.
- `uploadImage()` uploads with `upsert: true`. Writing a full image's name again writes the
  same bytes. Its `.thumb` is encoded from the same pixels, so at most the thumbnail's
  encoding changes. The upsert refreshes the object's `updated_at`, which restarts the
  orphan grace period when an admin re-picks an image that had become unreferenced. A
  custom `hash` passed to `uploadImage()` must be a real SHA-256 of the bytes.
- It uploads the thumbnail first, then the full image. If the full image fails, no row points
  at it and the thumbnail is left for the cleanup.

### Thumbnails: pre-generated 400 px variant (decision)

Supabase image transformations (the `/render/image/` endpoint) need a paid plan. Sisig does
not depend on them. `uploadImage()` instead encodes a second copy at most 400 px on its
longest side, stored next to the image as `<hash>.thumb.<ext>`.

- **Lists** use `imageUrls(client, row.image_path)?.thumbnailUrl`, and detail screens use
  `.url`.
- **Size.** THEME-05's list thumbnail is 72 pt, which is up to 216 px on a 3x phone, so
  400 px is sharp on every phone. A 400 px WebP is typically 15 to 40 KB, well under the
  150 KB budget per list image.
- **Transforms stay off.** With THEME-05's `AppImage` (PR #29), pass the thumbnail URL as the
  URI and leave `storageTransforms` off. If the project later moves to a plan with
  transformations, turning it on is optional. The `.thumb` files can then be dropped in a
  follow-up.
- **Menu list (not built yet).** The menu list screen will pass the thumbnail URL to
  `AppImage`. `menu_public` already returns `image_path` for items and categories. Until
  that screen exists, the thumbnail rendering part of DATA-11 AC4 cannot be shown in the
  app.

### Orphaned objects: `orphaned_storage_objects()`

Replacing or clearing an image leaves the old object in the bucket.
`public.orphaned_storage_objects(p_older_than interval default '24 hours')` lists them for
the DATA-15 cleanup job:

- **What it returns:** `bucket_id`, `name`, `size_bytes` and `last_written_at`
  (`greatest(created_at, updated_at)`) of every object in the two buckets that no image
  column references.
- **What counts as referenced:**
  - Archived, inactive and sold-out rows still count, because they can be restored.
  - The `.thumb` variant of a referenced image counts too.
- **What it checks:**
  - It checks `menu_items.image_path`, `menu_categories.image_path`, `rewards.image_path`,
    and DATA-10's `pages.hero_image_path` and `home_banners.image_path`.
  - `products.image_url` is a legacy full URL and is ignored.
  - The drift test in `18_image_storage.sql` fails while any `public` `*image_path` column
    is not read by the function (it looks for `select <column> from public.<table>` in the
    function body). A ticket that adds an image column must re-create the function in a new
    migration.
- **Grace period:** an object written (`greatest(created_at, updated_at)`) less than
  `p_older_than` ago is not reported, because the admin may not have saved the row yet.
  DATA-15 should check that an object is still returned by the function right before it
  removes it.
- **Exact match:** a path is referenced only if the column holds exactly
  `<bucket>/<name>`. A value in any other form (a full URL, a leading `/`) does not protect
  the object, and nothing in the database checks the format yet. Write image columns only
  from `uploadImage()`'s `imagePath`.
- **Who can run it:** it is `SECURITY DEFINER`, so RLS cannot hide a referencing row.
  Only `service_role` may execute it.
- **How to delete:** DATA-15 deletes the objects through the Storage API (`remove()`), not
  with SQL. A SQL delete would leave the file in the backing store, and storage blocks it
  anyway (`storage.protect_delete`).

### Risks

- **Hosted rollout:** the migrations insert into `storage.buckets` and create policies on
  `storage.objects`, as `postgres`. That is the documented pattern, but run
  `supabase db push --dry-run` against hosted dev first.
- **Local stack:** a local stack started with `-x storage-api` still has the storage tables,
  so the pgTAP tests run, but uploads need storage-api. CI starts it.

## Offers

Added in DATA-05. `public.offers` and `public.offer_claims` are the offers data model shared
by the OFFR RPCs, the app's offer screens (A4) and the admin offer editor (CMS-03). The
migrations are `*_create_offer_validators.sql`, `*_create_offers.sql`,
`*_create_offer_claims.sql` and `*_create_claim_offer.sql`.

### `offers`: config per type

`offer_type` decides the shape of `config`. Every type rejects keys it does not list
(`offer_config.unknown_key`), and a JSON `null` counts as absent.

| `offer_type` | `config` | Rules |
| --- | --- | --- |
| `percent_off` | `{"percent": 10, "max_discount_cents": 500}` | `percent` integer 1 to 100, required; `max_discount_cents` integer 1 to 1,000,000, optional |
| `amount_off` | `{"amount_cents": 300}` | integer 1 to 1,000,000, required |
| `free_item` | `{"menu_item_id": "<uuid>"}` | required; the menu item must exist and not be archived |
| `bogo` | `{"buy_menu_item_id" or "buy_category_id", "get_menu_item_id" or "get_category_id"}` | exactly one buy target and exactly one get target; each must exist and not be archived |
| `bonus_points` | `{"flat_points": 50}` or `{"multiplier": 2}` | exactly one; `flat_points` integer 1 to 100,000; `multiplier` a number above 1 and at most 5 |

`audience` decides who may claim and `audience_params` tunes it: `all` and `birthday_month`
take `{}`, `new_members` takes `{"days": 1-365}` and `inactive` takes `{"days": 1-730}`.

Row rules are named CHECK constraints: `offers_window_order` (`ends_at` after `starts_at`),
`offers_per_user_limit_positive`, `offers_total_cap_positive`,
`offers_total_cap_not_below_claimed` (an admin cannot lower the cap below the claims already
made), `offers_min_spend_cents_non_negative`, `offers_claim_validity_days_range` (1 to 365),
`offers_redeemable_channels_not_empty` and `offers_title_not_blank`. Defaults: one claim per
member, audience `all`, both channels, inactive, no minimum spend.

### One set of error keys for the database and the forms

Each `offer_type` has its own SQL function (`private.offer_config_errors_<type>`), and
`private.offer_config_errors(type, config)` dispatches to it. It returns the sorted error keys
(`offer_config.<field>.required | invalid_type | out_of_range`, plus `offer_config.not_object`,
`offer_config.unknown_key`, `offer_config.bogo.buy_target_required`,
`offer_config.bogo.get_target_required` and `offer_config.bonus_points.mode_required`).
`private.offer_audience_params_errors` does the same for `audience_params`.

The BEFORE INSERT OR UPDATE trigger `offers_enforce_rules` runs them and adds the
database-only keys `offer_config.<field>.not_found` for a missing or archived menu item or
category. It raises SQLSTATE `23514` with the constraint `offers_config_invalid` (or
`offers_audience_params_invalid`), the message `<constraint>: <keys>` and the keys
comma-separated in DETAIL. It re-validates only when `offer_type`, `config`, `audience` or
`audience_params` change, so archiving a menu item does not block other edits of an offer
that uses it.

`packages/api/src/offers.ts` runs the same rules in TypeScript (`offerConfigErrors`,
`offerAudienceParamsErrors`) and wraps them in zod (`offerConfigSchema(type)`,
`offerAudienceParamsSchema(audience)` and `offerInputSchema` for the whole form). Issue
messages are the same keys, and row rules use the constraint names. `offerErrorKeysFromDbError`
turns a PostgREST error into the same keys. The case table in
`supabase/tests/database/18_offer_config.sql` is run by pgTAP against SQL and by
`packages/api/src/offer-rules-drift.test.ts` against TypeScript, and the Jest test fails if a
key has no case. To change a rule: a new migration with `create or replace` on the SQL
function, the same change in `offers.ts`, and a case row.

These errors reach only admins, so they are not DATA-13 domain codes and add nothing to
`private.app_error_catalog()`.

### Material-field lock

Once `claimed_count > 0`, `offer_type` and `config` cannot change: the trigger raises `55000`
with a message that starts `offers_material_locked:` and tells the admin to duplicate the
offer and archive this one, so the reward never changes under members who claimed it. Only
those two columns are locked, as the ticket specifies: `min_spend_cents`,
`redeemable_channels`, the dates, the limits, `is_active` and `archived_at` stay editable, and
OFFR checks the first two against the live offer at redemption. Writing back an equal
`config` is not a change.

### Access

- Everyone, `anon` included, reads live offers: `is_active`, not archived, and inside the
  optional `starts_at`/`ends_at` window. Staff read every offer.
- Admins and owners (`is_admin()`, from the token as for `app_config`) insert and update
  through column grants that leave out `id`, `claimed_count`, `created_at` and `updated_at`.
  There is no DELETE: `archived_at` is the soft delete, and claims reference offers with
  `ON DELETE RESTRICT`.
- `offer_claims`: members read their own claims and staff read all. No API role, not even
  `service_role`, can insert, update or delete (AC4).

### Claiming: `claim_offer`

`public.claim_offer(p_offer_id, p_idempotency_key)` is `SECURITY DEFINER` and executable by
`authenticated` only. The member is `auth.uid()`; every other input is read from the
database.

1. A caller without a user id gets `42501`; a blank key, or one longer than 128 characters,
   gets `22023`.
2. It locks the offer row, so a double tap runs one claim at a time.
3. The member's claim with the same key is returned unchanged, even after the offer ends.
   The same key on another (visible) offer is `IDEMPOTENCY_CONFLICT` (SS009), also when both requests
   arrive at once.
4. Eligibility failures raise `OFFER_NOT_ELIGIBLE` (SS004) with the context `reason`:
   `not_available`, `ended` or `audience`. `not_available` covers a missing offer and every
   offer members were never shown (inactive, archived, not started). It is checked before
   the key conflict, so the RPC does not reveal that such an offer exists. `ended` stays
   separate on purpose: members may have seen the offer while it was live. The audience
   rules:
   - `new_members`: the profile was created within `days`.
   - `birthday_month`: `profiles.birthday_month` is the current month in the chain's time
     zone (`private.chain_timezone()`, `America/Edmonton`).
   - `inactive`: the account is older than `days`, and the ledger has no `pos_purchase`,
     `qr_counter`, `receipt` or `reward_redeem` entry in that time.
5. It inserts the claim with a random 8-character code (no 0, O, 1, I or L).
   `expires_at` is `claimed_at + claim_validity_days`, otherwise the offer's `ends_at`,
   otherwise NULL.

The limits are in the database, not only in the RPC. The BEFORE INSERT trigger
`offer_claims_enforce_limits` locks the offer and refuses the claim with
`OFFER_LIMIT_REACHED` (SS006) when the member holds `per_user_limit` claims that are not void.
It refuses with `OFFER_CAP_REACHED` (SS005) when `claimed_count` has reached `total_cap`.
Otherwise it increments `claimed_count`. In this ticket `claimed_count` only goes up: the
per-member limit ignores void claims, but `claimed_count` (and so the cap) counts every claim
made. The OFFR ticket that adds voiding decides how a void frees a slot, keeping the
material-field lock in mind.

`min_spend_cents` and `redeemable_channels` are checked at redemption (OFFR), not when a
member claims.

A claim can stay redeemable after its offer ends or is archived (`expires_at` is not capped
by `ends_at`), but the offers read policy then hides the offer from the member: they can
read their claim row, not the offer's title, terms or config. The wallet screen (A4) or the
OFFR tickets need a read path for it, either a policy that lets members read offers they
hold a claim on or a `SECURITY DEFINER` read RPC. DATA-05 keeps public reads to live offers
only.

`profiles.birthday_month` is editable by the member until `birthday_locked_at` is set, and
nothing sets it yet. A member could therefore change their birthday month to claim a
birthday offer, and `per_user_limit` is the only bound. Requiring `birthday_locked_at` is a
follow-up for the ticket that locks birthdays.

## Rules for the LOY tickets

These rules apply to LOY-01 (earning), LOY-03 (redemption), LOY-04 (reversals and
adjustments), DATA-06 (orders) and any other work that writes loyalty data.

1. **Write only through `SECURITY DEFINER` RPCs** added in migrations. No API role has a
   write grant on `locations`, `loyalty_settings`, `points_ledger`, `point_balances`,
   `rewards` or `reward_redemptions`: `authenticated` and `service_role` hold SELECT only,
   and `anon` holds SELECT on `locations`, `loyalty_settings` and `rewards` and nothing on
   the rest. Do not add write grants or write policies so that a client or an
   Edge Function can write these tables directly. Follow the function rules in
   [CONVENTIONS.md](../supabase/CONVENTIONS.md#security-definer-functions).
2. **Re-check roles in `user_roles`** for staff and admin actions. The `app_role` claim can
   be one token lifetime out of date. Set `created_by` only for staff and admin actions.
3. **Keep member identifiers out of identifier columns.** `points_ledger.source_id`,
   `points_ledger.idempotency_key`, `points_ledger.reason`, `points_ledger.metadata` and
   `reward_redemptions.idempotency_key` must not contain a user id, email, phone or any
   other member identifier. Anonymisation clears only `user_id`, so anything else in the
   row outlives the member.
4. **Never trust client-written order fields.** Members can insert `orders` rows directly
   today (the "Users can create orders" policy), with any `status`, `total_amount` and
   `points_earned` the client sends; only the non-negative checks apply. LOY-01 and DATA-06
   must never compute points from, or award points because of, client-written
   `orders.status`, `orders.total_amount` or `orders.points_earned`.
5. **Skip zero-point postings.** `post_points` rejects them (22023). An earn that rounds to
   0 points must not call it.
6. **Post only through `private.post_points`** (LOY-01), which writes the ledger row and the
   balance together and takes the balance lock first. Lock any redemption or claim row
   after it.
7. **Use the settings in effect at the time of the event.** Call
   `current_loyalty_settings(<event time>)` rather than relying on `now()`, and store the
   version's id in `settings_version_id`. The baseline is a placeholder until LOY-06.
8. **Handle `"-infinity"`.** The baseline `effective_from` reaches JavaScript as the string
   `"-infinity"`, which `Date` cannot parse.
9. **Reverse once, and negate correctly.** The database allows one reversal per entry but
   does not check its sign or size.
10. **Check `expires_at` on every code lookup.** Nothing expires codes automatically, and an
    `issued` row keeps its code reserved until its status changes.
11. **Do not hard-code the placeholder store's id.** Real stores will be new rows.
12. **Add pgTAP tests for each RPC** that call it as `anon`, as a member and as staff, and
    check both the success path and each rejection.

## Migration lifecycle

```mermaid
flowchart TD
  A["Branch off main<br/>(Jira key in the name)"] --> B["pnpm db:new name"]
  B --> C["Write the SQL: header comment,<br/>one concern, RLS, grants"]
  C --> D["Add or update pgTAP tests"]
  D --> E{"Docker available?"}
  E -->|yes| F["pnpm db:reset, db:test,<br/>db:lint, db:types"]
  E -->|no| G["Rely on CI to run them"]
  F --> H["Open the PR: migration, tests,<br/>database.types.ts, docs"]
  G --> H
  H --> I["CI: database, types-drift,<br/>lint-and-test, deno-tests, secrets"]
  I -->|fails| C
  I -->|passes| J{"Destructive change?"}
  J -->|yes| K["Audit and back up<br/>hosted dev data"]
  J -->|no| L["Review, then squash merge"]
  K --> L
  L --> M["db push --linked --dry-run"]
  M --> N["db push --linked"]
  N --> O["Check the result and any<br/>dashboard-only settings"]
```

A migration goes from a branch through CI and a squash merge, then someone pushes it to
the hosted dev project by hand. Nothing deploys migrations automatically.

### Steps

1. Create a branch off `main`, named as [CONTRIBUTING.md](../CONTRIBUTING.md) describes.
2. Run `pnpm db:new <snake_case_name>`. It creates
   `supabase/migrations/<timestamp>_<name>.sql`. Never pick a timestamp by hand.
3. Write the SQL. Start with a header comment: the Jira key, the one concern, why, any data
   impact, and "Forward-only: no existing migration is edited." Follow
   [CONVENTIONS.md](../supabase/CONVENTIONS.md).
4. Add or update pgTAP tests in `supabase/tests/database/`, and update each `plan(n)`.
5. If you have Docker, run `pnpm db:reset`, `pnpm db:test`, `pnpm db:lint` and
   `pnpm db:types`. Without Docker, push the branch and let CI run them.
6. Commit the migration, the tests, the regenerated `packages/api/src/database.types.ts`
   and doc updates (this guide, and the schema list in
   [supabase/README.md](../supabase/README.md)) in one PR.
7. Fill in the PR template's **Migration Impact** section. Put audit queries and data-loss
   notes in the migration header or in this guide as well, because the squash merge drops
   the PR description.
8. CI must pass: `database` (pgTAP tests and schema lint), `types-drift`, `lint-and-test`,
   `deno-tests` and `secrets`. See [DEVOPS-02-CI.md](DEVOPS-02-CI.md).
9. For a destructive change, follow the rules below before you merge.
10. Squash merge to `main`.
11. From an up-to-date `main`, push to hosted dev:
    [Apply migrations](#apply-migrations-after-a-merge).

### Destructive migrations

A migration is destructive when it can lose or reject existing data: dropping a table,
column or type, changing a column type, adding NOT NULL, adding a constraint or foreign key
that checks existing rows, or rewriting data.

1. **Audit hosted dev before you merge.** Run the queries that count the rows the
   migration would drop or reject, with `pnpm exec supabase db query --linked "<sql>"`.
   Record the result in the PR.
2. **Back up the affected data before you merge.** Export the rows to a file outside the
   repo. `pnpm exec supabase db dump --linked --data-only -f <file>` is one option. If it
   does not work on your machine, save the output of
   `pnpm exec supabase db query --linked "select * from public.<table>"`. The file holds
   personal data: keep it out of git and delete it when it is no longer needed.
3. **Put any backfill in the same PR, before the destructive migration.** After the merge
   there is no slot for it: migrations are forward-only, and `db push` stops when a local
   migration sorts before the last one applied on the remote (only `--include-all`
   overrides that, and it should not be used to rewrite history on a shared database).
4. **Fail loudly instead of deleting quietly.** For example,
   `20261106230040_retire_legacy_users.sql` adds a validated foreign key, so it fails with
   `23503` if an order has no profile, rather than deleting the order.
5. **Add checks that old rows might fail as `NOT VALID`**, and validate them in a later
   migration once the data is clean. `20261104180526_money_points_checks.sql` adds its
   checks this way; the validating migration does not exist yet.
6. **Get product-owner sign-off for data loss.** The legacy table drops in PR #19 record
   that decision in their migration headers.

### Audit queries for the open NOT VALID checks

`20261104180526_money_points_checks.sql` says to run "the audit queries in the PR
description" before applying it, and to validate the checks later. Those queries are not on
`main`. These queries count the rows each check would reject. Run them before the migration
that validates the checks (planned; no Jira key is recorded in the code):

```sql
select 'products.price' as rule, count(*) from public.products where price < 0
union all
select 'orders.total_amount', count(*) from public.orders where total_amount < 0
union all
select 'orders.points_earned', count(*) from public.orders where points_earned < 0
union all
select 'order_items.unit_price', count(*) from public.order_items where unit_price < 0;
```

Every count must be 0 before `alter table ... validate constraint ...` runs.

`locations_hours_valid` (added in DATA-09) is also `NOT VALID`. List the rows it would reject
before a migration validates it:

```sql
select id, hours from public.locations where not private.is_valid_weekly_hours(hours);
```

## Working with the hosted dev project

The Supabase CLI 2.122.0 is a root devDependency (locked in `pnpm-lock.yaml`), so run it as
`pnpm exec supabase ...`. CI installs the same version.

### One-time setup per machine

1. Install dependencies from the repo root:

   ```bash
   pnpm install
   ```

2. Sign the CLI in to your Supabase account. Your account needs access to the project.

   ```bash
   pnpm exec supabase login
   ```

3. Link the repo to the hosted dev project. The CLI stores the link in `supabase/.temp/`,
   which is gitignored.

   ```bash
   pnpm exec supabase link --project-ref dczjqhqpxbkikidtbntf
   ```

4. Check that the project is listed and linked:

   ```bash
   pnpm exec supabase projects list
   ```

While you are logged in, `db push` and `db query --linked` print "Initialising login
role..." and connect with a temporary role through the Supabase Management API. You do not
need the database password.

### Apply migrations after a merge

1. Update your local `main`, so the migration files match `main`.
2. List the pending migrations:

   ```bash
   pnpm exec supabase db push --linked --dry-run
   ```

3. Check that the list holds only the migrations you expect, in order.
4. Apply them:

   ```bash
   pnpm exec supabase db push --linked
   ```

5. Run the dry run again. It should list nothing.
6. If the change needs a dashboard-only setting (such as the access token hook), set it by
   hand.

`pnpm exec supabase migration list --linked` compares the local files with the migrations
recorded on the hosted project.

### Run SQL

```bash
pnpm exec supabase db query --linked "select count(*) from public.profiles"
```

The command prints the result rows as JSON. `-f <file.sql>` runs a file instead. The
temporary role can write tables that are read-only for the API roles (the placeholder store
was inserted this way), so grants and RLS do not protect you here. Run a SELECT first, and
make schema changes only through migrations.

### Seed data on hosted dev

`seed.sql` is local test data. On a push with `--include-seed`, the CLI records each seed
file's hash in `supabase_migrations.seed_files` and does not run a changed `seed.sql` again
on a later push. So:

- Do not run `db push --include-seed` on hosted dev again.
- Insert any row hosted dev needs by hand with `db query --linked`. For example, the
  placeholder store, copied from `seed.sql`:

  ```bash
  pnpm exec supabase db query --linked \
    "insert into public.locations (id, name, address, latitude, longitude, timezone, hours, ordering_enabled) values ('10ca7100-0000-4000-8000-000000000001', 'PLACEHOLDER Sisig Edmonton', 'PLACEHOLDER address, Edmonton, AB', 53.546100, -113.493800, 'America/Edmonton', '{}', false) on conflict do nothing"
  ```

### Check the access token hook

1. In the dashboard, open **Authentication → Hooks**.
2. Check that **Customize Access Token** is enabled and points to
   `private.custom_access_token_hook`.
3. To confirm it works, sign in as a test user and decode the payload of the access token
   (`session.access_token` from `supabase.auth.getSession()`). It must contain `app_role`.
   Until the sign-in screens exist (planned, AUTH-01 to AUTH-03), create test users in the
   dashboard.

### Connect the app

Set `apps/mobile/.env.local` as in [How the app chooses an environment](#how-the-app-chooses-an-environment).
[LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md) covers running the app against hosted dev.

### Do not

- Run `supabase db reset --linked`. It rebuilds the hosted database and deletes its data.
- Edit a migration that hosted dev has applied. Write a new one.
- Commit `supabase/.temp/`, `.env.local`, keys or backup files.

## Generated types

`packages/api/src/database.types.ts` holds TypeScript types for the `public` schema: tables
(Row, Insert, Update), enums and the RPCs. `createSupabaseClient` returns a
`SupabaseClient<Database>`, so `from()` and `rpc()` calls are type-checked.

```bash
pnpm db:start
pnpm db:types
```

`pnpm db:types` runs `supabase gen types typescript --local --schema public`. It writes to a
temporary file and replaces the committed file only if the output is not empty. If the
stack is not running, it exits 1 and leaves the committed file alone. `private` is not
typed, because clients cannot reach it.

The CI `types-drift` job starts a fresh stack from the migrations, runs `pnpm db:types`, and
fails if the file differs from the committed copy. It prints the diff. Without Docker, you
can apply that diff by hand. Commit the regenerated file in the same PR as the schema
change.

Do not edit or format the file by hand. The root `.prettierignore` lists it, so `pnpm format`
leaves it alone. Running Prettier on it directly would rewrite it and fail `types-drift`.

Things to know about the types:

- Timestamps are `string`. `loyalty_settings.effective_from` can be `"-infinity"`.
- Columns with a default are optional in `Insert`.
- `Functions` lists `is_staff`, `is_admin`, `is_owner`, `set_user_role`,
  `current_loyalty_settings`, (added in DATA-10) `current_legal_document`,
  `list_users_missing_legal_acceptance` and `random_active_verse`, and (DATA-09)
  `is_store_open`, `next_open_at` and `list_favourites`.
- `Views` lists `store_public` (DATA-09).

## Edge Functions

### What exists

| Path | What it is |
| --- | --- |
| `supabase/functions/whoami/` | Sample function. `GET` returns `{ user: { id, email, appRole } }`. `OPTIONS` returns 204. Other methods return 405. A missing or rejected token returns 401. |
| `supabase/functions/_shared/auth.ts` | `getBearerToken`, `authenticate`, `decodeJwtPayload`, `requireRole`, `authConfigFromEnv` |
| `supabase/functions/_shared/cors.ts` | CORS headers, preflight and JSON responses |
| `supabase/functions/_shared/errors.ts` | `AppError` and the error envelope `{ "error": { "code", "message" } }` |
| `supabase/functions/_shared/import_map.json` | An import map. `config.toml` does not reference it. |

Each function keeps `index.ts` to one `Deno.serve(...)` call and puts its logic in
`handler.ts`, so tests can import the handler without a server.

`authenticate` sends the caller's token to `GET <SUPABASE_URL>/auth/v1/user`, which rejects
expired, revoked or forged tokens. Only then does it read the `app_role` claim from the
token. An unknown or missing claim becomes `appRole: null`. `requireRole` returns 403 for a
role that is not allowed. `authConfigFromEnv` reads `SUPABASE_URL` and `SUPABASE_ANON_KEY`,
which Supabase sets for every function, and returns 500 "Server misconfigured" if either is
missing.

CORS allows any origin (`*`). `cors.ts` notes that it must be tightened before production.

### How functions are tested

The Deno tests (`_shared/auth_test.ts`, `_shared/errors_test.ts`,
`_shared/import_map_test.ts`, `whoami/handler_test.ts`) inject a fake `fetch`, so they need
no running stack. The `deno-tests` job in `.github/workflows/edge-functions.yml` runs on
every PR to `main`:

```bash
deno test --allow-all --no-config supabase/functions
deno fmt --check --no-config supabase/functions
deno lint --no-config supabase/functions
```

To call a function locally, start the stack and run
`pnpm exec supabase functions serve` (see [supabase/README.md](../supabase/README.md#edge-functions)).

### Deployment is not set up

No workflow deploys Edge Functions, and this guide has no record of a manual deploy to
hosted dev. The mobile app does not call any function.

## Testing

### pgTAP database tests

pgTAP is a unit-test framework for Postgres. The tests live in `supabase/tests/database/`
and run in file-name order.

| File | What it covers |
| --- | --- |
| `01_init.sql` | `public` and `private` schemas; `uuid-ossp`, `pg_cron` and `pgcrypto`; `job_runs`, `products`, `orders`, `order_items`; key columns |
| `02_identity.sql` | Structure of `profiles` and `user_roles`; `app_role` labels; policy names; the helpers and `set_user_role` exist; phone and birthday checks; defaults |
| `03_identity_behaviour.sql` | DATA-02 behaviour: sign-up creates one profile and one `customer` role; lower-cased email and email sync; sign-up without email fails; hook output and grants; stale JWT versus the `set_user_role` re-check; every role rule; direct writes to `user_roles` blocked by grants and by RLS; read isolation; helper truth table, including `anon`; phone and birthday rules |
| `04_set_user_role_lock.sql` | The `FOR UPDATE` owner lock comes before the last-owner count; a role change sets `updated_at` |
| `05_money_points_checks.sql` | Negative `price`, `total_amount`, `points_earned` and `unit_price` are rejected; the four checks exist and are `NOT VALID` |
| `06_legacy_schema_cleanup.sql` | Legacy tables and enum are gone; `orders.user_id` references `profiles`; staff policies are exactly `(select is_staff())`; staff versus customer reads; deleting a member deletes their orders |
| `07_locations.sql` | Columns, time zone default, `pos_type`, one read policy, one seeded `PLACEHOLDER` store, RLS on, SELECT-only for all three API roles |
| `08_loyalty_settings.sql` | One `-infinity` placeholder baseline; `current_loyalty_settings` at, before and after version boundaries; unique `effective_from`; SELECT-only grants; RLS and policy |
| `09_points_ledger_append_only.sql` | `postgres` cannot update or delete (23001); `service_role` cannot either (42501); privileges; nested-trigger updates rejected; deleting a member keeps the rows with `user_id` NULL and nothing else changed |
| `10_points_ledger_integrity.sql` | History index; idempotency per source type; one reversal per entry; `reversal_of` rule; location rule for in-store sources; chain-level sources; `delta` non-zero and bounded; member and staff reads |
| `11_balances_and_redemptions.sql` | Privileges on balances, redemptions and rewards; RLS on; code index; chain-wide balance; policy sets; member and staff reads; the public catalogue window; code unique among issued and reusable after; what a member deletion does to balances, orders and redemptions |
| `12_app_config.sql` | Columns, key check, RLS and policy set, grants; the ten fail-open baseline rows; `anon` and members read; `anon` writes refused by grants; member and staff writes refused or filtered by RLS; admin and owner insert, update and delete |
| `13_post_points.sql` | LOY-01: `post_points` is definer with an empty `search_path`, and no API role can run it; idempotent replay (earn and spend) and `IDEMPOTENCY_CONFLICT`; `INSUFFICIENT_POINTS` and `NEGATIVE_BALANCE` write nothing; settings version on earn rows, including `p_event_at`; every sign rule; input validation; actor re-check; counters; expiry keeps `last_activity_at`; reversals; balance equals the sum of deltas |
| `14_points_summary_history.sql` | LOY-02: grants (`anon` refused); summary for zero, mid, exact-cost and above-every-reward members, hidden rewards, inactivity expiry; staff get their own; history pages of 20 in stable order with no duplicates when a row arrives between fetches; limit and cursor validation; members and staff see only their own rows; labels, store, archived reward names, reversal links; `point_balances` published to Realtime |
| `16_cms_content.sql` | DATA-10: the PLACEHOLDER seed; columns, enum, RLS, policy sets and grants of the six CMS tables; Markdown-only, locale, slug, window and deep-link checks; `anon`, member and admin visibility of drafts, scheduled and expired rows; admin-only writes; published legal documents immutable for admins and `postgres`; publishing refuses a past `effective_at` and re-checks `user_roles`; `javascript:` Markdown links rejected; `current_legal_document` switching at `effective_at`; own-row acceptances, server `accepted_at`, the missing-acceptance list (locale fallback, role re-check); acceptances deleted with the member; weighted `random_active_verse` |
| `13_store_settings.sql` | Added in DATA-09. Singleton (`id` check, primary key, no insert or delete for admins); constraints on settings, closures and `locations.hours`; `anon` reads only the `store_public` fields; customer and admin writes; `is_store_open` for normal hours, overnight ranges, closures and both 2027 DST change dates; `next_open_at` |
| `13_favourites.sql` | Added in DATA-09. Structure, grants and policies; `anon` refused; own rows only; a repeated add with `on conflict do nothing` leaves one row; `list_favourites` drops archived items and hidden categories (also for staff); deleting a member deletes their favourites |
| `18_image_storage.sql` | DATA-11: both image buckets are public with the 2 MB and jpeg/png/webp limits; the four `storage.objects` policies; `anon`, members and staff cannot upload, change, delete or list; admins and owners upload, replace and delete within the path convention, and nothing else (wrong folder, non-hash name, other extension, other bucket, rename); `orphaned_storage_objects` grants, grace period (including re-uploads), thumbnails and archived rows; drift guard: the function reads every `public` `*image_path` column |
| `18_offer_config.sql` | DATA-05 AC1: the shared case table against the SQL validators; AC1 examples rejected by the trigger with their keys, constraint name and DETAIL; missing or archived menu references; `audience_params`; re-validation on update |
| `18_offers.sql` | DATA-05: columns, policies, table and column grants; AC2 window, limit and other row checks; AC3 material-field lock; cap below claims; `updated_at`; live-only reads for `anon` and members; admin-only writes; no DELETE |
| `18_offer_claims.sql` | DATA-05: AC4 no client writes; `claim_offer` grants; claim, idempotency and conflict; per-member limit and cap, including a direct insert; eligibility reasons; each audience; own-claims visibility; refused callers and keys |

How the tests work:

- Each file runs as `postgres` inside one transaction and rolls back at the end.
- Fixtures insert into `auth.users`, so the real sign-up trigger creates profiles and roles.
- Files switch role with `set local role authenticated` (or `anon`) and fake the token with
  a `pg_temp.act_as(uid, app_role)` helper that sets `request.jwt.claims`. They call the
  hook function directly. They cannot show that the hook is enabled on a hosted project.
- Each file uses its own UUID prefix for fixtures (for example `09000000-...`; 03 and 04
  both use `00000000-...`) and avoids
  data that a later migration might add.

Run them with `pnpm db:test` (needs the local stack, so Docker). The CI `database` job runs
the same command after `supabase start`, which applies every migration and then `seed.sql`
(`07_locations.sql` reads the seeded store). Docker is not available on the team's main
Mac, so these tests have been verified in CI, not locally.

### Concurrency test

Added in LOY-01. pgTAP runs in one transaction, so it cannot run postings in parallel.
`supabase/tests/concurrency/post_points_concurrency.sh` (`pnpm db:test:concurrency`) uses
`psql` against the local stack (`SISIG_LOCAL_DB_URL`, default port 54322; it refuses any
host but `127.0.0.1` or `localhost`). It creates two throwaway members and runs, 50 at a
time: 50 earns for a member with no balance row (45 keys, 5 of them sent twice side by
side), 20 spends, 30 spends that overdraw (exactly 25 succeed, 5 raise
`INSUFFICIENT_POINTS`), and 10 keys posted by both members at once (one winner and one
`IDEMPOTENCY_CONFLICT` per key). After each phase it checks that the balance equals the sum
of the ledger deltas. It deletes the members at the end; their ledger rows stay,
anonymised, because the ledger is append-only. CI runs it in the
`database` job after the pgTAP tests. The Deno version of this test, against PostgREST,
belongs to the DATA-08 harness.

`pnpm db:lint` runs `supabase db lint` on `public` and `private` and fails on errors. CI runs
it in the `database` job.

## Troubleshooting

Local-stack problems (Docker, `db:reset`, stale types, function 500s) are in
[supabase/README.md](../supabase/README.md#troubleshooting).

| Symptom | Cause | Fix |
| --- | --- | --- |
| App throws at launch: "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY must be set" | `apps/mobile/.env.local` is missing or incomplete | Create it ([Environments](#how-the-app-chooses-an-environment)) and restart the dev server |
| A staff, admin or owner account sees only its own rows | No `app_role` claim: the hook is off on that project, or the token was issued before the role change | Check the hook ([steps](#check-the-access-token-hook)); sign out and back in |
| `permission denied for table ...` (42501) | The role has no grant for that command, for example any write to the DATA-04 tables, or `anon` reading `points_ledger` | Expected. Writes go through RPCs. |
| `new row violates row-level security policy for table ...` | No INSERT policy, or WITH CHECK failed (for example `order_items`) | Expected today; see [Known issues](#known-issues) |
| An UPDATE or DELETE returns no error but changes nothing | No policy for that command, so RLS hides every row | Expected; use the RPC for that change |
| `infinite recursion detected in policy for relation ...` | A policy reads its own table | Use a helper function ([CONVENTIONS.md](../supabase/CONVENTIONS.md)) |
| `points_ledger is append-only: UPDATE is not allowed` (23001) | Any update or delete on the ledger | Add a correcting or `reversal` row |
| `duplicate key value violates unique constraint "points_ledger_source_type_idempotency_key_key"` | A direct insert posted the same event twice | Post through `post_points`, which returns the first row on a replay |
| `IDEMPOTENCY_CONFLICT` (SS009) from a points RPC | The same idempotency key was reused with a different payload | Use a new key for a new intent (added in LOY-01) |
| `NEGATIVE_BALANCE` (SS013) from `post_points` | A posting with `p_allow_negative` would take the balance below 0, which Q-A2-04 has not allowed yet | Expected until the owner decides Q-A2-04 (LOY-01) |
| `Invalid Date` from `loyalty_settings.effective_from` | The baseline is `"-infinity"` | Handle the value explicitly |
| A change to `seed.sql` never reaches hosted dev | The CLI records seed files by hash | Insert the rows with `db query --linked` |
| `db push` lists migrations you did not expect, or refuses one | Your `main` is behind, or a timestamp sorts before the last applied migration | Update `main`; rename a clashing migration ([README](../supabase/README.md#timestamp-clashes)) |
| `types-drift` fails | The committed types do not match the migrations | Run `pnpm db:types`, or apply the diff CI prints |
| `set_user_role` with an unknown user shows "A database error occurred" | It raises `P0002` "User not found", which `normalizeError` in `packages/api/src/client.ts` does not map (permission denials, `42501`, map to `PERMISSION_DENIED`) | Known issue; read `error.details` |

## Known issues

1. **The hook on hosted dev is unconfirmed.** Until someone checks the dashboard, assume
   staff access may not work there.
2. **Creating an order with items fails.** `useCreateOrder` in
   `packages/api/src/mutations.ts` inserts the order, then its items. `order_items` has no
   INSERT policy, so the second insert fails and the order row is left without items. No
   screen calls the hook yet. Orders belong to DATA-06 (planned).
3. **Orders trust the client.** Members can insert orders with any `status`,
   `total_amount` and `points_earned`. No role can update or delete orders through the API.
4. **Staff cannot read other members' order items.** `order_items` has no staff policy.
5. **Deleting a user who granted a role fails.** `user_roles.granted_by` references
   `profiles` with no ON DELETE action, so the delete fails with `23503`. AUTH-05 (planned)
   must handle it.
6. **Sign-up needs an email.** `profiles.email` is NOT NULL, so a sign-up without an email
   fails. Sign-up metadata is not copied into `profiles`.
7. **Realtime DELETE events on `point_balances` expose deleted members' ids** (LOY-02).
   Realtime does not apply RLS to DELETE events, and the event carries `user_id`. Rows are
   deleted only when a member is deleted (AUTH-05). The app does not subscribe to DELETE;
   AUTH-05 should move live balance updates to a private broadcast channel.
8. **An admin can demote another admin, or an owner who is not the last.**
   `set_user_role` only stops admins from granting `admin` or `owner`. No test covers these
   cases.
9. **Money and points checks are `NOT VALID`.** Old rows are not checked until a validating
   migration runs.
10. **`updated_at` is mostly not maintained.** Only `offers` (DATA-05) has a trigger for it.
11. **Error mapping is out of date.** `normalizeError` still maps the old `PERM` and
    `NTFND` codes, which the database no longer raises, and does not map `P0002`.
12. **Postgres versions differ.** The local stack and CI run Postgres 15; hosted dev runs
    Postgres 17.
13. **Some `config.toml` keys are not CLI settings.** `[project]`, `[db] seed_file_path`,
    `[auth] email_autoconfirm` and `[auth] other_providers` do not appear in the template
    that `supabase init` writes for CLI 2.122.0. The seed still runs, from the CLI's default
    path. GitHub and Google sign-in are not configured (that needs `[auth.external.*]`
    blocks), and auth redirect URLs are not set (planned, AUTH-01).
14. **Redemption codes do not expire on their own.** No job moves `issued` rows to
    `expired`.
15. **Edge Functions are not deployed**, and their CORS setting allows any origin.
16. **The table owner can still truncate `points_ledger`**, which skips the append-only
    trigger. Only the API roles lost TRUNCATE.
17. **`pnpm db:reset` does not start the stack.** Run `pnpm db:start` first.
18. **`db:reset` timing is not measured.** The 3-minute target in
    [supabase/README.md](../supabase/README.md) has not been checked.
