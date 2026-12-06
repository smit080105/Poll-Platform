import { randomBytes, createHash } from 'node:crypto';
import { prisma } from '../database.js';

const REFRESH_COOKIE_NAME = 'pollwave_refresh';
const REFRESH_TOKEN_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export const hashRefreshToken = (token) => createHash('sha256').update(token).digest('hex');

export const readRefreshToken = (req) => {
  const cookies = (req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator === -1) continue;
    const name = cookie.slice(0, separator).trim();
    if (name === REFRESH_COOKIE_NAME) {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    }
  }
  return null;
};

export const setRefreshCookie = (res, token) => {
  const attributes = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${Math.floor(REFRESH_TOKEN_LIFETIME_MS / 1000)}`
  ];
  if (process.env.NODE_ENV === 'production') attributes.push('Secure');
  res.setHeader('Set-Cookie', attributes.join('; '));
};

export const clearRefreshCookie = (res) => {
  res.setHeader('Set-Cookie', [
    `${REFRESH_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : [])
  ].join('; '));
};

export const createRefreshSession = async (userId) => {
  const token = randomBytes(48).toString('base64url');
  await prisma.refreshSession.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(token),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_LIFETIME_MS)
    }
  });
  return token;
};
