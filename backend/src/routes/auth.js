import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { prisma } from '../database.js';
import { authenticate } from '../middleware/auth.js';
import { validateEmail } from '../utils/validators.js';
import { signJwt } from '../utils/jwt.js';
import { logError } from '../utils/logger.js';
import { getRateLimitStore } from '../utils/rateLimitStore.js';
import { createRefreshSession, readRefreshToken, hashRefreshToken, setRefreshCookie, clearRefreshCookie } from '../utils/refreshSession.js';

const router = Router();

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  store: getRateLimitStore(),
});

export const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Too many registration attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  store: getRateLimitStore(),
});

const normalizeEmail = (value = '') => value.trim().toLowerCase();
const normalizeName = (value = '') => value.trim();
const normalizeOrganizerCode = (value = '') => typeof value === 'string' ? value.trim() : '';
const matchesOrganizerCode = (providedCode, configuredCode) => {
  const normalizedProvidedCode = normalizeOrganizerCode(providedCode);
  const normalizedConfiguredCode = normalizeOrganizerCode(configuredCode);

  if (!normalizedProvidedCode || !normalizedConfiguredCode) {
    return false;
  }

  const providedHash = createHash('sha256').update(normalizedProvidedCode, 'utf8').digest();
  const configuredHash = createHash('sha256').update(normalizedConfiguredCode, 'utf8').digest();

  if (providedHash.length !== configuredHash.length) {
    return false;
  }

  return timingSafeEqual(providedHash, configuredHash);
};

// Register
router.post('/register', registrationLimiter, async (req, res) => {
  try {
    const { email, password, name, role, organizerCode } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      return res.status(400).json({ error: 'Email, password, and name are required.' });
    }

    const cleanedEmail = normalizeEmail(email);
    const cleanedName = normalizeName(name);

    if (!cleanedEmail || !password || !cleanedName) {
      return res.status(400).json({ error: 'Email, password, and name are required.' });
    }

    if (cleanedName.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long.' });
    }

    if (!validateEmail(cleanedEmail)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }

    if (Array.from(password).length < 12) {
      return res.status(400).json({ error: 'Password must be at least 12 characters.' });
    }

    if (Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password must not exceed 72 UTF-8 bytes.' });
    }

    const userRole = role === undefined
      ? 'PARTICIPANT'
      : typeof role === 'string' ? role.trim().toUpperCase() : '';
    if (!['ORGANIZER', 'PARTICIPANT'].includes(userRole)) {
      return res.status(400).json({ error: 'Role must be ORGANIZER or PARTICIPANT.' });
    }

    if (userRole === 'ORGANIZER') {
      const configuredCode = process.env.ORGANIZER_SIGNUP_CODE;
      if (!configuredCode) {
        return res.status(503).json({ error: 'Organizer registrations are not enabled.' });
      }
      if (!matchesOrganizerCode(organizerCode, configuredCode)) {
        return res.status(403).json({ error: 'A valid organizer registration code is required.' });
      }
    }

    const existingUser = await prisma.user.findUnique({ where: { email: cleanedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        email: cleanedEmail,
        password: hashedPassword,
        name: cleanedName,
        role: userRole
      }
    });

    const token = signJwt(
      { id: user.id, email: user.email, role: user.role },
      { expiresIn: '15m' }
    );
    const refreshToken = await createRefreshSession(user.id);
    setRefreshCookie(res, refreshToken);

    res.status(201).json({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role }
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    logError(req, error, 'Register request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Login
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanedEmail = normalizeEmail(email);

    if (!cleanedEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    if (!validateEmail(cleanedEmail)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }

    const user = await prisma.user.findUnique({ where: { email: cleanedEmail } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      return res.status(423).json({
        error: 'Account temporarily locked due to repeated failed login attempts.'
      });
    }

    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      const failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      let lockedUntil = null;
      if (failedLoginAttempts >= 5) {
        const lockMinutes = Math.min(60, 5 * (2 ** Math.min(failedLoginAttempts - 5, 3)));
        lockedUntil = new Date(Date.now() + lockMinutes * 60 * 1000);
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts, lockedUntil }
      });
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if ((user.failedLoginAttempts || 0) > 0 || user.lockedUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null }
      });
    }

    const token = signJwt(
      { id: user.id, email: user.email, role: user.role },
      { expiresIn: '15m' }
    );
    const refreshToken = await createRefreshSession(user.id);
    setRefreshCookie(res, refreshToken);

    res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role }
    });
  } catch (error) {
    logError(req, error, 'Login request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Issue a new access token from a refresh cookie and rotate the refresh token
router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = readRefreshToken(req);
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh session not found.' });
    }

    const session = await prisma.refreshSession.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
      include: { user: true }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session is invalid or expired.' });
    }

    await prisma.refreshSession.delete({ where: { id: session.id } });
    const nextRefreshToken = await createRefreshSession(session.userId);
    setRefreshCookie(res, nextRefreshToken);

    const token = signJwt(
      { id: session.user.id, email: session.user.email, role: session.user.role },
      { expiresIn: '15m' }
    );
    res.json({
      token,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role
      }
    });
  } catch (error) {
    logError(req, error, 'Refresh session request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Revoke the current refresh session
router.post('/logout', async (req, res) => {
  const refreshToken = readRefreshToken(req);
  if (refreshToken) {
    await prisma.refreshSession.updateMany({
      where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
  clearRefreshCookie(res);
  res.status(204).end();
});

// Get current user
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, name: true, role: true, createdAt: true }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.json(user);
  } catch (error) {
    logError(req, error, 'Get current user request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;