import { zValidator } from '@hono/zod-validator';
import { validationError } from '@mm/core';
import type { ValidationTargets } from 'hono';
import type { ZodType } from 'zod';

const FIELD_LABELS: Record<string, string> = {
  accountId: 'Account',
  counterAccountId: 'Destination account',
  categoryId: 'Category',
  openingBalance: 'Opening balance',
  openingDate: 'Opening date',
  parentId: 'Parent category',
  last4: 'Last 4 digits',
};

function label(field: string): string {
  const last = field.split('.').pop() ?? field;
  const known = FIELD_LABELS[last];
  if (known) return known;
  const words = last.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * zValidator that turns a Zod failure into our error shape (R12):
 * `{ error: { code: "VALIDATION_ERROR", message, field } }` with the first issue.
 */
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue?.path.map(String).join('.') || undefined;
      let message = issue?.message ?? 'Invalid input';
      if (field && issue?.code === 'invalid_type' && /received undefined/.test(message)) {
        message = `${label(field)} is required`;
      } else if (field && message.startsWith('Invalid input')) {
        message = `${label(field)}: ${message.replace(/^Invalid input:?\s*/, '') || 'invalid value'}`;
      }
      throw validationError(message, field);
    }
  });
}
