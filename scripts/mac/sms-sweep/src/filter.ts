/**
 * The phone filter (SPEC §6.7, v0.25): the same regex the iPhone Shortcut runs, so the sweep sends
 * exactly what the Shortcut would have sent.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** `scripts/sms/shortcut-filter.regex`, from `scripts/mac/sms-sweep/src/`. */
export const FILTER_PATH = fileURLToPath(
  new URL('../../../sms/shortcut-filter.regex', import.meta.url),
);

/** Turns the filter's leading inline flags (`(?is)`) into JavaScript flags, as check-filter.mjs does. */
export function compileFilter(source: string): RegExp {
  const text = source.trim();
  const [, inline = ''] = text.match(/^\(\?([a-z]+)\)/) ?? [];
  return new RegExp(text.replace(/^\(\?[a-z]+\)/, ''), inline);
}

export function loadFilter(path: string = FILTER_PATH): RegExp {
  return compileFilter(readFileSync(path, 'utf8'));
}
