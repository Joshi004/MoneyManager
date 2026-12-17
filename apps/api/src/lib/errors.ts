import { DomainError, ERROR_STATUS, type ApiErrorBody } from '@mm/core';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

/** Central error handler: every error leaves the API as `{ error: { code, message } }` (R12). */
export function handleError(err: Error, c: Context): Response {
  if (err instanceof DomainError) {
    return c.json(err.toBody(), ERROR_STATUS[err.code]);
  }
  if (err instanceof HTTPException) {
    const status = err.status;
    const body: ApiErrorBody = {
      error: {
        code: status === 404 ? 'NOT_FOUND' : status >= 500 ? 'INTERNAL' : 'VALIDATION_ERROR',
        message: err.message || 'Request failed',
      },
    };
    return c.json(body, status);
  }
  if (err instanceof SyntaxError) {
    return c.json<ApiErrorBody>(
      { error: { code: 'VALIDATION_ERROR', message: 'The request body is not valid JSON' } },
      400,
    );
  }
  console.error('Unhandled error', err);
  return c.json<ApiErrorBody>(
    { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } },
    500,
  );
}

export function handleNotFound(c: Context): Response {
  return c.json<ApiErrorBody>({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
}
