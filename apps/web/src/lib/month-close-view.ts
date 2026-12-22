import type { CloseSection } from '@mm/core';
import { sectionId } from './month-close';

/**
 * Scroll a checklist section into view (UX_PLAN U14.2). Each section has a scroll margin, so it
 * lands below the phone's fixed bar.
 */
export function scrollToSection(section: CloseSection, behavior: ScrollBehavior = 'smooth') {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById(sectionId(section))
    ?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : behavior });
}
