/**
 * Kite's answer to the stock check (SPEC §6.6, v0.19), from the check page's URL. The only place in
 * the web app that validates with Zod, so only that page's chunk loads it.
 */
import { KiteCheckSchema, type KiteCheck } from '@mm/core';

/** The check page's URL fragment: Kite's figures (`#k=…`), an error (`#error=…`), or nothing. */
export function readKiteFragment(hash: string): { check: KiteCheck } | { error: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const error = params.get('error');
  if (error) return { error };
  const k = params.get('k');
  if (!k) return null;
  try {
    const parsed = KiteCheckSchema.safeParse(JSON.parse(k));
    return parsed.success ? { check: parsed.data } : { error: "Kite's answer couldn't be read" };
  } catch {
    return { error: "Kite's answer couldn't be read" };
  }
}
