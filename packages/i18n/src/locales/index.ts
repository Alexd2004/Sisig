import enCAShell from './en-CA/shell.json';
import enCAUi from './en-CA/ui.json';

/**
 * Every shipped language, keyed by BCP 47 tag, with one JSON file per namespace.
 *
 * To add a language, add `locales/<tag>/<namespace>.json` for each namespace and one
 * entry here (a React Native bundle cannot discover files at runtime). The locales
 * test fails if a folder is missing from this map or a file's keys differ from en-CA.
 */
export const resources = {
  'en-CA': { ui: enCAUi, shell: enCAShell },
};

/** Namespaces: `ui` for the shared UI kit (packages/ui), `shell` for the app shell and screens. */
export const NAMESPACES = ['ui', 'shell'] as const;
export type Namespace = (typeof NAMESPACES)[number];

export type ResourceLocale = keyof typeof resources;

/** Locales with resource files, in registration order. */
export const SUPPORTED_LOCALES = Object.keys(resources) as ResourceLocale[];
