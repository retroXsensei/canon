/** Error with an HTTP status and a machine-readable code, rendered by middleware/errorHandler.js (SPEC §7.1). */
export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message human-readable, safe to show to users
   * @param {object} [details]
   */
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (what = 'Resource') => new ApiError(404, 'NOT_FOUND', `${what} not found`);
export const badRequest = (message) => new ApiError(400, 'BAD_REQUEST', message);
export const forbidden = () => new ApiError(403, 'FORBIDDEN', 'You do not have permission to do that');

/** Throws 422 when a shared validator reported errors, otherwise returns the normalised value. */
export function unwrap({ value, errors }) {
  if (errors) throw new ApiError(422, 'VALIDATION_ERROR', 'Some fields are invalid', { fields: errors });
  return value;
}
