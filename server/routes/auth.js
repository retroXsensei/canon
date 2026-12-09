import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { validateRegister, validateLogin } from '../../shared/validation.js';
import { ApiError, unwrap } from '../lib/errors.js';
import { toPublicUser } from '../lib/dto.js';
import { User, MediaItem } from '../models/index.js';

const ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when the user does not exist, so both failure paths cost one bcrypt check (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('canon-timing-equaliser', ROUNDS);
const invalidCredentials = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username/email or password');

const promisify = (fn) => new Promise((resolve, reject) => fn((err) => (err ? reject(err) : resolve())));

/** New session id on every login (prevents session fixation), then the session variables of SPEC §6. */
async function startSession(req, user) {
  await promisify((cb) => req.session.regenerate(cb));
  req.session.userId = String(user._id);
  req.session.username = user.username;
  req.session.loggedInAt = new Date().toISOString();
  await promisify((cb) => req.session.save(cb));
}

export async function publicUser(user) {
  const media = user.favorites?.length ? await MediaItem.find({ _id: { $in: user.favorites.map((f) => f.mediaId) } }).lean() : [];
  return toPublicUser(user, media);
}

/** @param {{ authLimiter: import('express').RequestHandler, cookieOptions: object }} deps */
export function authRouter({ authLimiter, cookieOptions }) {
  const router = Router();

  router.post('/register', authLimiter, async (req, res) => {
    const input = unwrap(validateRegister(req.body));
    const [nameTaken, emailTaken] = await Promise.all([User.exists({ username: input.username }), User.exists({ email: input.email })]);
    const fields = {};
    if (nameTaken) fields.username = 'That username is taken';
    if (emailTaken) fields.email = 'An account with this email already exists';
    if (nameTaken || emailTaken) throw new ApiError(409, 'CONFLICT', 'Account already exists', { fields });

    let user;
    try {
      user = await User.create({ username: input.username, email: input.email, displayName: input.displayName, passwordHash: await bcrypt.hash(input.password, ROUNDS) });
    } catch (err) {
      if (err.code !== 11000) throw err;
      const field = Object.keys(err.keyPattern ?? { username: 1 })[0];
      throw new ApiError(409, 'CONFLICT', 'Account already exists', { fields: { [field]: 'Already taken' } });
    }
    await startSession(req, user);
    res.status(201).json({ user: toPublicUser(user) });
  });

  router.post('/login', authLimiter, async (req, res) => {
    const { identifier, password } = unwrap(validateLogin(req.body));
    const user = await User.findOne({ $or: [{ username: identifier }, { email: identifier }] }).select('+passwordHash');
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw invalidCredentials();
    await startSession(req, user);
    res.json({ user: await publicUser(user) });
  });

  router.post('/logout', async (req, res) => {
    if (req.session) await promisify((cb) => req.session.destroy(cb));
    res.clearCookie('canon.sid', cookieOptions);
    res.status(204).end();
  });

  router.get('/me', async (req, res) => {
    const s = req.session ?? {};
    const user = s.userId ? await User.findById(s.userId) : null;
    res.json({
      user: user ? await publicUser(user) : null,
      session: { loggedInAt: user ? (s.loggedInAt ?? null) : null, recentSearches: s.recentSearches ?? [], lastViewed: s.lastViewed ?? [] },
    });
  });

  return router;
}
