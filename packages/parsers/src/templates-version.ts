/**
 * The version of the built-in templates (and twin pairs), recorded with every proposal in the
 * message decision log (SPEC §6.7, UX_PLAN U2), so each proposal names the template set that made
 * it. Bump it whenever TEMPLATES or TWINS change: `test/templates-version.test.ts` fails until the
 * new version and the templates' hash are added to its table.
 */
export const TEMPLATES_VERSION = '2026-12-21.1';
