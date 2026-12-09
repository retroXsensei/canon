import mongoose from 'mongoose';
import { ApiError } from '../lib/errors.js';

/** Mutations must be JSON: blocks HTML-form CSRF (forms cannot send application/json). Empty bodies are fine. */
export function requireJson(req, _res, next) {
  const hasBody = req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length']) > 0;
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && hasBody && !req.is('application/json')) {
    return next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Requests must be sent as application/json'));
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.session?.userId) return next(new ApiError(401, 'UNAUTHENTICATED', 'Please log in first'));
  next();
}

const send = (res, status, code, message, details) => res.status(status).json({ error: details ? { code, message, details } : { code, message } });

/** Single place that turns any error into the SPEC §7.1 shape. Internals are logged, never returned. */
// Express only treats 4-argument functions as error handlers, hence the unused `_next`.
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) return send(res, err.status, err.code, err.message, err.details);
  if (err.type === 'entity.parse.failed') return send(res, 400, 'BAD_REQUEST', 'Malformed JSON body');
  if (err.type === 'entity.too.large') return send(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  if (err instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(Object.entries(err.errors).map(([path, e]) => [path, e.message]));
    return send(res, 422, 'VALIDATION_ERROR', 'Some fields are invalid', { fields });
  }
  if (err.code === 11000) return send(res, 409, 'CONFLICT', 'That already exists');
  console.error(err);
  return send(res, 500, 'INTERNAL', 'Something went wrong');
}
