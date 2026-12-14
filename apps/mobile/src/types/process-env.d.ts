// The app does not load @types/node, so declare the one environment lookup it uses.
// Expo replaces `process.env.EXPO_PUBLIC_*` at build time; only public values may use that prefix.
declare const process: {
  env: {
    readonly EXPO_PUBLIC_SUPABASE_URL?: string;
    readonly EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
    /** Dev builds only: force the app locale, for example en-XA (pseudo) or any shipped locale (PLAT-09). */
    readonly EXPO_PUBLIC_LOCALE?: string;
  };
};
