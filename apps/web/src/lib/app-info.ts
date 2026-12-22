/**
 * About this build (Settings › About, UX_PLAN U15): the git commit and the build time, injected
 * by Vite's `define` (vite.config.ts); "dev" and no date where it isn't (Vitest).
 */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
export const BUILD_DATE: string | null =
  typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : null;

/** Where the setup guides are read (`docs/setup/*.md` in the repository). */
export const GUIDES_URL = 'https://github.com/Joshi004/MoneyManager/blob/main/docs/setup/';
