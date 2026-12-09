import { describe, it, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { errorHandler } from '../middleware/errorHandler.js';

function fakeRes() {
  const res = { statusCode: 0, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
}

describe('errorHandler', () => {
  it('maps Mongoose validation errors to 422 with field messages', () => {
    const err = new mongoose.Error.ValidationError();
    err.addError('title', new mongoose.Error.ValidatorError({ message: 'Title is too long', path: 'title' }));
    const res = errorHandler(err, {}, fakeRes(), () => {});
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toEqual({ code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details: { fields: { title: 'Title is too long' } } });
  });

  it('maps duplicate-key errors to 409', () => {
    const res = errorHandler(Object.assign(new Error('E11000 duplicate key canon.users index: email_1'), { code: 11000 }), {}, fakeRes(), () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.error.message).not.toMatch(/E11000|email_1/);
  });

  it('logs unexpected errors server-side and returns a generic 500 without internals', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = errorHandler(new Error('pool exhausted at /srv/canon/node_modules/mongodb/lib/cmap/connection_pool.js:42'), {}, fakeRes(), () => {});
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});
