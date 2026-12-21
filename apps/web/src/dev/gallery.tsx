/**
 * Component gallery (development builds only; UX_PLAN U3.8, DESIGN.md §24). Collects every
 * `*.gallery.tsx` under src/components: each exports a `title` and a default component that
 * shows its cases. `?only=<title>` shows one entry, for screenshots.
 */
import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import type { ThemePref } from '@/data/local-prefs';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface GalleryModule {
  title: string;
  default: ComponentType;
}

const modules = import.meta.glob<GalleryModule>('/src/components/**/*.gallery.tsx', {
  eager: true,
});

const entries = Object.entries(modules)
  .map(([path, m]) => ({ path, title: m.title, Component: m.default }))
  .sort((a, b) => a.title.localeCompare(b.title));

const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const THEMES: ThemePref[] = ['system', 'light', 'dark'];

export function GalleryPage() {
  const [params] = useSearchParams();
  const only = params.get('only');
  const theme = useTheme();
  const shown = only ? entries.filter((e) => slug(e.title) === only) : entries;

  return (
    <div className="min-h-dvh bg-background pt-safe pb-safe text-foreground">
      <header className="sticky top-0 z-10 border-b bg-background/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <h1 className="text-title font-semibold">Component gallery</h1>
          <div role="radiogroup" aria-label="Theme" className="ml-auto flex gap-1">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme.pref === t}
                onClick={() => theme.setTheme(t)}
                className={cn(
                  'h-9 cursor-pointer rounded-lg px-3 text-sm capitalize pointer-coarse:h-11',
                  theme.pref === t ? 'bg-primary text-primary-foreground' : 'bg-secondary',
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <nav
          aria-label="Components"
          className="mx-auto mt-2 flex max-w-5xl flex-wrap gap-x-3 gap-y-1"
        >
          {entries.map((e) => (
            <a
              key={e.path}
              href={`?only=${slug(e.title)}`}
              className="inline-flex min-h-7 items-center text-sm text-primary"
            >
              {e.title}
            </a>
          ))}
          {only ? (
            <a href="?" className="inline-flex min-h-7 items-center text-sm text-primary">
              All
            </a>
          ) : null}
        </nav>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-6">
        {shown.map(({ path, title, Component }) => (
          <section key={path} aria-labelledby={slug(title)}>
            <h2 id={slug(title)} className="mb-3 text-headline font-semibold">
              {title}
            </h2>
            <Component />
          </section>
        ))}
      </main>
      <Toaster />
    </div>
  );
}
