import React from 'react';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { TamaguiProvider, Theme } from '@tamagui/core';
import { tamaguiConfig } from './tamagui.config';
import { resetReduceMotionCache } from './useReduceMotion';

export type TestScheme = 'light' | 'dark';

/**
 * Renders UI inside the Tamagui provider and theme, as the app does at runtime.
 * The providers are a wrapper, so `rerender` keeps them.
 */
export function renderWithTheme(ui: React.ReactElement, scheme: TestScheme = 'light') {
  function ThemeWrapper({ children }: { children: React.ReactNode }): JSX.Element {
    return (
      <TamaguiProvider config={tamaguiConfig} defaultTheme={scheme}>
        <Theme name={scheme}>{children}</Theme>
      </TamaguiProvider>
    );
  }
  return render(ui, { wrapper: ThemeWrapper });
}

/**
 * Settles pending promise callbacks inside act. React Native's Jest setup
 * replaces Promise with a polyfill that schedules callbacks with setImmediate,
 * so a chain such as `.finally` needs a few event-loop turns, not a microtask.
 */
export async function settlePromises(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
}

/** Non-test .ts/.tsx files under `dir`, recursively (for source-scanning tests). */
export function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return listSourceFiles(path);
    }
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
  });
}

type ReduceMotionListener = (enabled: boolean) => void;

/**
 * Sets the OS Reduce Motion answer for useReduceMotion (added in THEME-04) and
 * captures its change listener. Call it before rendering. The cached value is
 * set too, so components see `enabled` from their first render; pass
 * `{ cold: true }` to start from the pre-answer default (false) instead.
 * `emit` simulates the user toggling the setting while the app is open.
 */
export function mockReduceMotion(
  enabled: boolean,
  { cold = false }: { cold?: boolean } = {}
): { emit(next: boolean): void } {
  resetReduceMotionCache(cold ? false : enabled);
  const listeners: ReduceMotionListener[] = [];
  (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(enabled);
  (AccessibilityInfo.addEventListener as jest.Mock).mockImplementation(
    (event: string, listener: ReduceMotionListener) => {
      if (event === 'reduceMotionChanged') {
        listeners.push(listener);
      }
      return {
        remove: () => {
          const index = listeners.indexOf(listener);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        },
      };
    }
  );
  return {
    emit(next: boolean) {
      act(() => {
        listeners.forEach((listener) => listener(next));
      });
    },
  };
}

const originalPlatformOS = Object.getOwnPropertyDescriptor(Platform, 'OS');

/** Makes Platform.OS report `os` until restorePlatform() runs. */
export function setPlatform(os: 'ios' | 'android'): void {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

/** Undoes setPlatform. Call it in afterEach. */
export function restorePlatform(): void {
  if (originalPlatformOS) {
    Object.defineProperty(Platform, 'OS', originalPlatformOS);
  }
}

/**
 * Fake timers that freeze Animated frames (requestAnimationFrame), so running
 * animations do not update views outside act, and that drive component timers.
 * setImmediate stays real: settlePromises and React Native's Promise polyfill
 * rely on it. Pair with jest.useRealTimers() in afterEach.
 */
export function freezeAnimationTimers(): void {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
}
