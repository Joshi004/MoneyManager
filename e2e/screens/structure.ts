import type { Page } from '@playwright/test';

/**
 * Structural checks of `pnpm screens` (UX_PLAN U16.1, DESIGN.md §24 *Accessibility*): each page
 * has one `main` landmark and one `h1`, and on touch screens every control is a 44 × 44 px target
 * (R21; axe's `target-size` asks for 24 px only).
 */

/** Controls the target check looks at. */
const CONTROLS = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="radio"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
].join(', ');

/**
 * Controls smaller than 44 px on purpose: a selector and the reason. An inline link inside a
 * sentence, a control inside a 44 px label or row that takes the tap, and a 1 px input whose
 * label is the target are exempt by rule, not listed here.
 */
export const TARGET_EXEMPT: { selector: string; why: string }[] = [];

export interface SmallTarget {
  control: string;
  width: number;
  height: number;
}

/** The page's landmarks and headings: counts of `main` and `h1` in the document. */
export function structure(page: Page): Promise<{ mains: number; h1s: string[] }> {
  return page.evaluate(() => ({
    mains: document.querySelectorAll('main, [role="main"]').length,
    h1s: [...document.querySelectorAll('h1')].map((h) => h.textContent?.trim() ?? ''),
  }));
}

/** Every visible control under 44 × 44 px that no rule or exemption covers. */
export function smallTargets(page: Page): Promise<SmallTarget[]> {
  return page.evaluate(
    ({ controls, exempt }) => {
      const MIN = 44;
      // Sub-pixel layout (44 px in rem) can measure 43.99.
      const big = (w: number, h: number) => w >= MIN - 0.5 && h >= MIN - 0.5;
      const TAP =
        'a[href], button, label, summary, [role="button"], [role="link"], [role="option"], [role="radio"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="tab"]';

      /** The element's tap area: its box, or a larger hit-area pseudo-element around it. */
      const area = (el: Element) => {
        const r = el.getBoundingClientRect();
        let w = r.width;
        let h = r.height;
        for (const pseudo of ['::before', '::after']) {
          const s = getComputedStyle(el, pseudo);
          if (s.content === 'none' || s.position !== 'absolute' || s.pointerEvents === 'none') {
            continue;
          }
          w = Math.max(w, parseFloat(s.width) || 0);
          h = Math.max(h, parseFloat(s.height) || 0);
        }
        return { w, h };
      };

      const describe = (el: Element) => {
        const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
        const name =
          el.getAttribute('aria-label') ??
          (el as HTMLElement).innerText?.trim().replace(/\s+/g, ' ') ??
          '';
        const id = el.getAttribute('data-testid');
        return `${role} "${name.slice(0, 40)}"${id ? ` [${id}]` : ''}`;
      };

      const out: { control: string; width: number; height: number }[] = [];
      for (const el of document.querySelectorAll(controls)) {
        if (!(el instanceof HTMLElement)) continue;
        if (el.closest('[aria-hidden="true"], [inert]')) continue;
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (exempt.some((e) => el.matches(e))) continue;
        const { w, h } = area(el);
        if (big(w, h)) continue;

        // A 1 px input (a styled radio or checkbox): its label is the target.
        if (w <= 2 && h <= 2 && el instanceof HTMLInputElement) {
          const labels = [...(el.labels ?? [])];
          if (
            labels.some((l) =>
              big(l.getBoundingClientRect().width, l.getBoundingClientRect().height),
            )
          ) {
            continue;
          }
        }
        // Inside a 44 px label, row link or button that takes the tap.
        let parent = el.parentElement;
        let covered = false;
        while (parent && parent !== document.body) {
          if (parent.matches(TAP)) {
            const p = area(parent);
            if (big(p.w, p.h)) covered = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (covered) continue;
        // A link inside a sentence.
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
          const text = el.parentElement?.textContent?.trim() ?? '';
          if (text.length > (el.textContent?.trim().length ?? 0) + 1) continue;
        }
        out.push({ control: describe(el), width: Math.round(w), height: Math.round(h) });
      }
      return out;
    },
    { controls: CONTROLS, exempt: TARGET_EXEMPT.map((e) => e.selector) },
  );
}
