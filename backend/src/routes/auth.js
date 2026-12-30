import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { prisma } from '../database.js';
import { authenticate } from '../middleware/auth.js';
import { validateEmail } from '../utils/validators.js';
import { signJwt } from '../utils/jwt.js';
import { logger, logError } from '../utils/logger.js';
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

// Shared by password reset and email verification: limits token churn (each
// forgot-password request replaces the previous reset link) and token guessing.
export const accountRecoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many account recovery attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  store: getRateLimitStore(),
});

const normalizeEmail = (value = '') => value.trim().toLowerCase();
const normalizeName = (value = '') => value.trim();
const normalizeOrganizerCode = (value = '') => typeof value === 'string' ? value.trim() : '';
const hashSecurityToken = (token) => createHash('sha256').update(token).digest('hex');
const createSecurityToken = () => randomBytes(32).toString('base64url');
const validateNewPassword = (password) => {
  if (typeof password !== 'string') return 'Password is required.';
  if (Array.from(password).length < 12) return 'Password must be at least 12 characters.';
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must not exceed 72 UTF-8 bytes.';
  return null;
};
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
    const verificationToken = createSecurityToken();

    const user = await prisma.user.create({
      data: {
        email: cleanedEmail,
        password: hashedPassword,
        name: cleanedName,
        role: userRole,
        emailVerificationTokenHash: hashSecurityToken(verificationToken),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
      }
    });

    if (process.env.NODE_ENV !== 'production') {
      const appUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
      logger.info({ verificationUrl: `${appUrl}/verify-email?token=${verificationToken}` }, 'Email verification link created');
    }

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

// Send an account recovery link without revealing whether the email exists
router.post('/forgot-password', accountRecoveryLimiter, async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string'
      ? normalizeEmail(req.body.email)
      : '';

    if (email) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        const resetToken = createSecurityToken();
        await prisma.user.update({
          where: { id: user.id },
          data: {
            passwordResetTokenHash: hashSecurityToken(resetToken),
            passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000)
          }
        });

        if (process.env.NODE_ENV !== 'production') {
          const appUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
          logger.info({ resetUrl: `${appUrl}/reset-password?token=${resetToken}` }, 'Password reset link created');
        }
      }
    }

    res.json({
      message: 'If an account exists for that email, a password reset link has been sent.'
    });
  } catch (error) {
    logError(req, error, 'Forgot password request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Replace a password using a valid, unexpired recovery token
router.post('/reset-password', accountRecoveryLimiter, async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const passwordError = validateNewPassword(req.body?.password);

    if (!token) {
      return res.status(400).json({ error: 'Reset token is required.' });
    }
    if (passwordError) {
      return res.status(400).json({ error: passwordError });
    }

    const user = await prisma.user.findUnique({
      where: { passwordResetTokenHash: hashSecurityToken(token) }
    });
    if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt <= new Date()) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
    }

    const hashedPassword = await bcrypt.hash(req.body.password, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null
        }
      }),
      prisma.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() }
      })
    ]);

    clearRefreshCookie(res);
    res.json({ message: 'Password has been reset. Please sign in again.' });
  } catch (error) {
    logError(req, error, 'Reset password request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Confirm email ownership using a token
router.post('/verify-email', accountRecoveryLimiter, async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token) {
      return res.status(400).json({ error: 'Verification token is required.' });
    }

    const user = await prisma.user.findUnique({
      where: { emailVerificationTokenHash: hashSecurityToken(token) }
    });
    if (!user || !user.emailVerificationExpiresAt || user.emailVerificationExpiresAt <= new Date()) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired.' });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null
      }
    });
    res.json({ message: 'Email address verified.' });
  } catch (error) {
    logError(req, error, 'Email verification request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Create a fresh verification link for the authenticated account
router.post('/email-verification/request', accountRecoveryLimiter, authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.emailVerifiedAt) {
      return res.json({ message: 'Email address is already verified.' });
    }

    const verificationToken = createSecurityToken();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationTokenHash: hashSecurityToken(verificationToken),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
      }
    });

    if (process.env.NODE_ENV !== 'production') {
      const appUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
      logger.info({ verificationUrl: `${appUrl}/verify-email?token=${verificationToken}` }, 'Email verification link created');
    }

    res.json({ message: 'If email delivery is configured, a verification link has been sent.' });
  } catch (error) {
    logError(req, error, 'Email verification request failed');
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
router.get('/me/export', authenticate, async (req, res) => {
  try {
    const [user, polls, participations, auditLogs] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: { id: true, email: true, name: true, role: true, emailVerifiedAt: true, createdAt: true }
      }),
      prisma.poll.findMany({
        where: { organizerId: req.user.id },
        select: {
          id: true,
          shortId: true,
          title: true,
          description: true,
          type: true,
          startDate: true,
          endDate: true,
          maxVotes: true,
          minimumVotes: true,
          isPublic: true,
          status: true,
          createdAt: true,
          options: { select: { id: true, text: true } }
        },
        orderBy: { createdAt: 'asc' }
      }),
      prisma.participation.findMany({
        where: { userId: req.user.id },
        select: {
          poll: {
            select: { id: true, shortId: true, title: true, startDate: true, endDate: true, status: true }
          }
        },
        orderBy: { poll: { createdAt: 'asc' } }
      }),
      prisma.auditLog.findMany({
        where: { actorId: req.user.id },
        select: { action: true, targetType: true, targetId: true, metadata: true, createdAt: true },
        orderBy: { createdAt: 'asc' }
      })
    ]);

    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      exportedAt: new Date().toISOString(),
      account: user,
      polls,
      participations,
      auditLogs,
      privacyNote: 'Ballot choices are not linked to participant accounts and are not included in this export.'
    });
  } catch (error) {
    logError(req, error, 'Export account data request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete an account after password confirmation. Organizer polls must be deleted first.
router.delete('/me', authenticate, async (req, res) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) return res.status(400).json({ error: 'Current password is required.' });

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, password: true }
    });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (!await bcrypt.compare(password, user.password)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const ownedPolls = await prisma.poll.count({ where: { organizerId: user.id } });
    if (ownedPolls > 0) {
      return res.status(409).json({
        error: 'Delete all polls you organize before deleting your account.',
        code: 'ACCOUNT_HAS_POLLS'
      });
    }

    await prisma.$transaction([
      prisma.participation.deleteMany({ where: { userId: user.id } }),
      prisma.user.delete({ where: { id: user.id } })
    ]);

    clearRefreshCookie(res);
    res.status(204).end();
  } catch (error) {
    logError(req, error, 'Delete account request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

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