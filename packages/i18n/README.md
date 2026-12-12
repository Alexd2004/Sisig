# @sisig/i18n

Translations and formatting for the Sisig apps. Added in PLAT-09.

English (en-CA) is the only shipped language for v1. Everything here is set up so that
French (fr-CA) or another language can be added later with resource files plus one registration
entry, and no component code changes (see "Adding a language").

- **Translations:** one i18next instance (i18next 25 + react-i18next 15) with bundled JSON
  resource files, one file per namespace.
- **Formatting:** the app's only formatters for prices (CAD), points, dates and pickup times.
  They moved here from `packages/ui/src/format` (THEME-02) with the same signatures.
- **Pseudo-locale:** `en-XA`, generated from the en-CA files, to find truncation.

Only this package imports `i18next` and `react-i18next`. `@sisig/ui` and `@sisig/mobile`
import from `@sisig/i18n`, so there is never a second i18next copy holding another language.

## Why i18next

The ticket names i18next + expo-localization. It is plain JavaScript (no native code, so
`expo install --check` does not cover it and it needs no dev-client rebuild), handles
namespaces, interpolation, plurals and fallbacks, and has typed React bindings. A hand-written
`t()` would need all of that rebuilt before French ships.

Versions: `i18next ~25.10` and `react-i18next ~15.7`. i18next 27 declares `node >= 22` and CI
runs Node 18, so 27 is out; 25.10 is the line whose Hermes plural fallback was checked here
(26 could be adopted later with react-i18next 16/17 after re-running the plural test). `expo-localization ~15.0.3` (the SDK 51
version) is a dependency of `apps/mobile`, not of this package, because it is a native module.

## Namespaces and files

| Namespace | File | Used by |
|---|---|---|
| `ui` | `src/locales/<locale>/ui.json` | Shared components in `packages/ui` (points units, "Was $x", form labels) |
| `shell` | `src/locales/<locale>/shell.json` | `apps/mobile`: tabs and headers, shell components, placeholder and tab screens. The default namespace. |

`src/locales/index.ts` registers each locale.

## Using it

```tsx
import { useFormat, useTranslation } from '@sisig/i18n';

function Total({ cents }: { cents: number }) {
  const { t } = useTranslation(); // 'shell' namespace; useTranslation('ui') in packages/ui
  const { formatPrice } = useFormat(); // bound to the active locale
  return <Text>{t('order.cartTotal', { total: formatPrice(cents) })}</Text>;
}
```

- Add the English text to the right JSON file and call `t('key')`. Pass values as
  interpolation (`{{name}}`), never by joining strings, so translators can reorder them.
- Plurals use i18next v4 keys: `key_one` and `key_other`, called with `count`.
- In `apps/mobile`, ESLint fails on raw strings in JSX (`react/jsx-no-literals`) and on raw
  strings in text props (`title`, `label`, `accessibilityLabel`, ...). See `apps/mobile/.eslintrc.js`.
- Outside React, `i18n.t('shell:key')` and the plain formatters use the active locale too.
- Change the language with `setAppLocale()`, never `i18n.changeLanguage()`: only `setAppLocale`
  builds the pseudo-locale bundles and falls back to en-CA for unknown locales.
- `@sisig/ui` still exports `formatPrice` and the points formatters (and keeps
  `packages/ui/src/format/format.ts` as a deprecated re-export) so older imports keep working.
  New code imports from `@sisig/i18n`.

The instance initialises synchronously when the package is imported, so `t()` works in Jest
without a provider. The app picks the locale at startup in `apps/mobile/src/i18n/app-locale.ts`
(device language through expo-localization, en-CA if there are no resources for it).

## Formatters

All take an optional `{ locale }` (default: the active app locale). Dates and times take an
optional `{ timeZone }` (default `America/Edmonton`, the seeded `locations.timezone`); pass a
location's own zone when a screen has it. Invalid input throws `RangeError`.

| Function | en-CA | fr-CA |
|---|---|---|
| `formatPrice(1499)` (integer cents, CAD) | `$14.99` | `14,99 $` (no-break space) |
| `formatPoints(1250)` / `formatPoints(1)` | `1,250 pts` / `1 pt` | needs fr-CA resources |
| `formatPointsSpoken(1250)` (screen readers) | `1,250 points` | needs fr-CA resources |
| `formatPointsValue(1250)` | `1,250` | `1 250` |
| `formatDate(date, { style })` (`short`, `medium`, `long`) | `Thu, Jan 15` | `jeu. 15 janv.` |
| `formatPickupTime(date)` | `11:30 a.m.` (Node) / `11:30 AM` (Hermes) | `11 h 30` (Node) / `11:30` (Hermes) |


## Hermes caveats (verified)

React Native 0.74.5 ships Hermes `hermes-2024-06-28-RNv0.74.3`. Running
`scripts/hermes-intl-probe.js` through its macOS VM
(`react-native/sdks/hermesc/osx-bin/hermes`) showed:

- `Intl` has only `Collator`, `DateTimeFormat`, `NumberFormat` and `getCanonicalLocales`.
  **No `Intl.PluralRules`**, `Intl.Locale`, `RelativeTimeFormat` or `ListFormat`, and no
  `NumberFormat.prototype.formatToParts`. The formatters use none of them.
- Without `PluralRules`, i18next falls back to "1 is `one`, everything else is `other`". That is
  correct for English. Points pass `count: Math.abs(n)` so `-1` is `1 pt` on both Hermes and
  Node. `src/plurals-without-intl.test.ts` runs the formatters with `PluralRules` deleted.
- Prices and grouped numbers match Node exactly, including fr-CA's U+00A0 no-break spaces.
- Dates match Node. **Times differ:** Hermes prints `11:30 AM` where Node prints
  `11:30 a.m.`, and Hermes uses a 12-hour clock for every locale unless told otherwise, so
  `formatPickupTime` sets `hourCycle` per language (`h23` for French). Jest asserts Node's output.
- An invalid time zone throws `RangeError` in both.

To re-run the probe (macOS only):

```bash
HERMES="$(cd apps/mobile && node -p "require('path').dirname(require.resolve('react-native/package.json'))")/sdks/hermesc/osx-bin/hermes"
"$HERMES" packages/i18n/scripts/hermes-intl-probe.js   # compare with: node packages/i18n/scripts/hermes-intl-probe.js
```

The macOS VM may not match Hermes on Android, so check prices and times on an Android device
(`EXPO_PUBLIC_LOCALE=fr-CA` once fr-CA resources exist) before shipping a second language.

## Pseudo-locale (truncation testing)

`en-XA` turns `Sign in` into `[Šîĝñ îñ~~~]`: accented so hard-coded English stands out, about
40% longer to expose truncation, and bracketed so a clipped end is visible. Placeholders such as
`{{value}}` are kept. Numbers and dates format like en-CA.

Run the app in it with a dev build:

```bash
EXPO_PUBLIC_LOCALE=en-XA pnpm -F @sisig/mobile dev   # dev builds only; release builds ignore it
```

`src/pseudo.test.ts` and `apps/mobile/src/i18n/pseudo-locale.test.tsx` check every string and a
rendered shell in `en-XA`.

## Adding a language

1. Copy `src/locales/en-CA/` to `src/locales/<tag>/` (for example `fr-CA`) and translate every
   value. Keep the keys and `{{placeholders}}`; add plural forms the language needs.
2. Register the folder in `resources` in `src/locales/index.ts` (one import line per file and
   one entry, `'fr-CA': { ui: frCAUi, shell: frCAShell }`). A React Native bundle cannot discover
   files at runtime, so this registration is needed; `src/locales.test.ts` fails if a folder is
   not registered or its keys differ from en-CA (plural suffixes such as `_many` may differ).
3. Check two things that depend on the language rather than its text. For French both are
   already handled in the code, except the polyfill:
   - Plurals: if its rules differ from "1 = one" (French treats 0 as `one` and adds `many`),
     load the `@formatjs/intl-pluralrules` polyfill on Hermes before shipping (see Hermes caveats).
   - Clock: `hourCycleFor` in `src/config.ts` uses 24-hour time for French and 12-hour time for
     everything else. Add the language there if it uses a 24-hour clock.
4. Run `pnpm -F @sisig/i18n test`, then the app with `EXPO_PUBLIC_LOCALE=<tag>` on iOS and Android.

The device language then selects it automatically (`resolveAppLocale` in apps/mobile).
