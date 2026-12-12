# Haptics

Added in UXQ-08. This doc covers which interactions vibrate, which feedback type each one plays, and how the app keeps to those rules.

## Rules

- **Haptics confirm a meaningful moment.** Ordinary taps never vibrate: navigation, list rows, tabs, secondary and ghost buttons, text fields. Only the interactions in the table below and the kit's built-in cases play feedback.
- **Screens name the interaction, never the feedback type.** Call `useHaptics().play(event)` from `@sisig/ui`. The primitives (`impactLight()` and the rest) are for kit components; the grep test fails if app code calls them. The `HAPTIC_EVENTS` table in `packages/ui/src/haptics/hapticEvents.ts` is the only place that decides the type.
- **Only the wrapper touches the native API.** `apps/mobile/src/haptics/expoHaptics.ts` is the only file that may import `expo-haptics`, and nothing may use React Native's `Vibration`. ESLint (`no-restricted-imports` in `packages/config/eslint.config.js`) and a Jest grep test (`apps/mobile/src/haptics/haptics-imports.test.ts`) enforce this across `apps/mobile` and `packages/ui`.
- **One haptic per moment.** A success or error toast (THEME-04) already plays its notification. If a screen shows "Points added!" as a success toast, it does not also call `play('pointsEarned')`. Use one or the other.
- **No in-app setting.** The app follows the OS setting (see below). A user-level toggle is not part of v1.

## Conventions

| Interaction | `play(event)` | Feedback | expo-haptics call |
|---|---|---|---|
| Category chips | `categorySelect` | Selection | `selectionAsync()` |
| Segmented control | `segmentChange` | Selection | `selectionAsync()` |
| Favourite toggle (on and off) | `favouriteToggle` | Light impact | `impactAsync(Light)` |
| Redeem complete | `redeemComplete` | Success notification | `notificationAsync(Success)` |
| Offer claimed | `offerClaimed` | Success notification | `notificationAsync(Success)` |
| Points earned | `pointsEarned` | Success notification | `notificationAsync(Success)` |
| Destructive confirm (the confirm button of a destructive `Dialog`) | `destructiveConfirm` | Warning notification | `notificationAsync(Warning)` |

Built into the kit (no screen call needed):

| Component | Feedback | Added in |
|---|---|---|
| Primary `Button` press | Light impact | THEME-02 |
| Success toast | Success notification | THEME-04 |
| Error toast | Error notification | THEME-04 |

Play the haptic when the outcome is known: after the redeem, claim or favourite request succeeds, not when the user taps. For a destructive confirm, call `play('destructiveConfirm')` in the `Dialog`'s `onConfirm`. `Dialog` does not play it by itself.

To add an interaction, add a row to `HAPTIC_EVENTS` and to the table above.

```tsx
import { useHaptics } from '@sisig/ui';

const haptics = useHaptics();
const onFavourite = async () => {
  await toggleFavourite(itemId);
  haptics.play('favouriteToggle');
};
```

## How it works

```mermaid
flowchart LR
  S["Screen: useHaptics().play(event)"] --> T["HAPTIC_EVENTS table<br/>(packages/ui)"]
  K["Kit: Button, Toast"] --> P
  T --> P["HapticsProvider<br/>(packages/ui seam)"]
  P --> W["expoHaptics.ts<br/>(apps/mobile)"]
  W -->|"app active, not web"| E["expo-haptics"]
```

- `@sisig/ui` holds the seam: the `Haptics` interface, `HapticsProvider`, `useHaptics()` and the event table. Without a provider every method is a no-op, so the kit and its tests need no native module.
- `apps/mobile/src/haptics/AppHapticsProvider.tsx` mounts the expo-haptics implementation once in `app/_layout.tsx`, inside `AppThemeProvider` and above every screen.
- **Never in the background.** Each call checks `AppState.currentState === 'active'` first and does nothing otherwise. iOS also reports `inactive` while a system sheet is in front (Face ID, Apple Pay, alerts), so play the haptic after the sheet has closed, or it is dropped. The likely case is `redeemComplete` after a Face ID confirm.
- **Never an error.** Rejections and throws from the native side (no vibrator, unsupported hardware) are swallowed.

## OS settings and platforms

| Platform | What the user turns off | Result |
|---|---|---|
| iOS | Settings > Sounds & Haptics > System Haptics | No haptics. The OS silences the feedback generators expo-haptics uses. |
| Android 13+ | Settings > Sound & vibration > Vibration & haptics (master switch) | No haptics. The OS mutes the vibrator. |
| Android | "Touch feedback" / "Vibrate on touch" only, with vibration otherwise on | **Haptics may still play.** See the gap below. |
| Android 12 and below | Any setting | **Not guaranteed.** There is no master vibration switch, and the touch feedback toggle does not apply (see the gap below). |
| Android | Do Not Disturb or silent mode | Depends on the device and Android version. Not verified; check on a device. |

**Android fallback.** Android has no direct equivalent of the iOS feedback generators. expo-haptics 13 (Expo SDK 51) plays each type as a short, low-amplitude vibration waveform. On Android 8+ selection and light impact use the same waveform; success, warning and error each have their own two- or three-pulse pattern. Devices without a vibrator do nothing. The `VIBRATE` permission comes from the expo-haptics Android manifest; `app.json` needs no change.

**Known gap (UXQ-08 AC2 on Android).** expo-haptics 13 drives the vibrator directly (no vibration usage attributes) instead of `View.performHapticFeedback`, so Android does not apply its "touch feedback" toggle, and on Android 12 and below no single setting is guaranteed to silence it. JavaScript cannot read that setting without a custom native module. The fix is to switch the Android path to `performAndroidHapticsAsync` (expo-haptics 14, Expo SDK 52) in the SDK upgrade ticket. iOS meets AC2 fully.

## Native module: rebuild the dev client

`expo-haptics` is a native module, added in UXQ-08. After pulling this change, rebuild the dev client (`pnpm -F @sisig/mobile exec expo run:android`, or `expo run:ios`). An older dev client fails at startup because the native module is missing.

## Testing

- `packages/ui/src/haptics/haptics.test.tsx`: each event plays its specified feedback and nothing else; partial and missing providers are no-ops.
- `apps/mobile/src/haptics/expoHaptics.test.ts`: each feedback calls the right expo-haptics function and type on iOS and Android; nothing fires in the background, while inactive or on web; errors are swallowed. expo-haptics is mocked.
- `apps/mobile/src/haptics/AppHapticsProvider.test.tsx`: `play()` through the mounted provider reaches expo-haptics with the specified type.
- `apps/mobile/src/haptics/haptics-imports.test.ts`: the wrapper-only rule, and that app code calls `play()` rather than the primitives.
- The feel on hardware and the OS settings table above need a manual check on a real iPhone and Android phone (simulators and most emulators have no haptics).
