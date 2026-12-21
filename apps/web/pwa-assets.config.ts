import { createAppleSplashScreens, defineConfig } from '@vite-pwa/assets-generator/config';

/**
 * Light and dark launch images for the installed iPhone app (UX_PLAN U4.4). Run
 * `pnpm --filter @mm/web assets`, then copy the logged `apple-touch-startup-image` links into
 * index.html. The images are written next to the source (public/splash/) and aren't precached.
 * Only splash screens: the icons in public/ are kept as they are (empty icon sizes below).
 * One device per distinct screen size; the backgrounds are the page colours of index.css.
 */
export default defineConfig({
  preset: {
    transparent: { sizes: [], favicons: [] },
    maskable: { sizes: [] },
    apple: { sizes: [] },
    appleSplashScreens: createAppleSplashScreens(
      {
        padding: 0.6,
        resizeOptions: { background: '#f4f4f6', fit: 'contain' },
        darkResizeOptions: { background: '#070709', fit: 'contain' },
        linkMediaOptions: { log: true, addMediaScreen: true, basePath: '/splash/', xhtml: false },
        png: { compressionLevel: 9, quality: 60 },
      },
      ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 16 Plus', 'iPhone 16', 'iPhone 16e'],
    ),
  },
  images: ['public/splash/logo.svg'],
});
