import React, { createContext, useContext } from 'react';

/**
 * Image request settings (added in THEME-05).
 *
 * `storageTransforms` turns on Supabase Storage image transformations, so
 * AppImage asks the server for a resized image instead of the original upload.
 * Transformations are a paid-plan feature: with it on and the feature
 * unavailable, every request fails and AppImage shows its fallback. It is off
 * until the menu image buckets (DATA-11) exist and the plan is confirmed; then
 * wrap the app once, for example:
 *
 *   const imageConfig = { storageTransforms: true }; // module level, stable
 *   <ImageConfigProvider value={imageConfig}>
 *
 * If the plan has no transformations, DATA-11 should store pre-sized
 * renditions and pass the thumbnail rendition's URI to AppImage instead.
 */
export interface ImageConfig {
  storageTransforms: boolean;
}

const defaultImageConfig: ImageConfig = { storageTransforms: false };

const ImageConfigContext = createContext<ImageConfig>(defaultImageConfig);

interface ImageConfigProviderProps {
  value: ImageConfig;
  children: React.ReactNode;
}

export function ImageConfigProvider({ value, children }: ImageConfigProviderProps): JSX.Element {
  return <ImageConfigContext.Provider value={value}>{children}</ImageConfigContext.Provider>;
}

/** The active image settings (transforms off unless an ImageConfigProvider says otherwise). */
export function useImageConfig(): ImageConfig {
  return useContext(ImageConfigContext);
}
