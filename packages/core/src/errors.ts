/** Error codes used in API responses: `{ "error": { "code", "message", "field"? } }` (R12). */
export type ErrorCode = 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'NOT_FOUND' | 'CONFLICT' | 'INTERNAL';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    /** The input field the error refers to, when there is one (for inline form errors). */
    field?: string;
  };
}

export const ERROR_STATUS: Record<ErrorCode, 400 | 401 | 404 | 409 | 500> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL: 500,
};

/** A business-rule failure. The API turns it into an ApiErrorBody with the matching status. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly field: string | undefined;

  constructor(code: ErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.field = field;
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.field ? { field: this.field } : {}),
      },
    };
  }
}

export const validationError = (message: string, field?: string) =>
  new DomainError('VALIDATION_ERROR', message, field);
export const unauthorized = (message: string) => new DomainError('UNAUTHORIZED', message);
export const notFound = (message: string) => new DomainError('NOT_FOUND', message);
export const conflict = (message: string, field?: string) =>
  new DomainError('CONFLICT', message, field);
