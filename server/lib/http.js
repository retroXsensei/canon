// Query-string parsing for the REST contract (SPEC §7.1): typed, bounded, 400 on anything else.
import mongoose from 'mongoose';
import { badRequest, notFound } from './errors.js';

export function intParam(raw, fallback, min, max, name) {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw badRequest(`${name} must be a whole number`);
  const n = Number(raw);
  if (n < min || n > max) throw badRequest(`${name} must be between ${min} and ${max}`);
  return n;
}

export function enumParam(raw, allowed, fallback, name) {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !allowed.includes(raw)) throw badRequest(`${name} must be one of ${allowed.join(', ')}`);
  return raw;
}

export function paging(query) {
  const page = intParam(query.page, 1, 1, 1000, 'page');
  const pageSize = intParam(query.pageSize, 20, 1, 50, 'pageSize');
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export const paginated = (data, { page, pageSize }, totalItems) => ({
  data,
  pagination: { page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize) },
});

/** Path ids that are not ObjectIds can never exist, so they are a plain 404. */
export function objectId(id, what) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw notFound(what);
  return new mongoose.Types.ObjectId(id);
}
