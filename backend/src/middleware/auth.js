import { verifyJwt } from '../utils/jwt.js';
import { prisma } from '../database.js';

const getToken = (req) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) return null;

  return authHeader.slice('Bearer '.length);
};

export const optionalAuthenticate = async (req, res, next) => {
  const token = getToken(req);
  if (token === null) return next();

  let claims;
  try {
    claims = verifyJwt(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: claims.id },
      select: { id: true }
    });
    if (!user) return res.status(401).json({ error: 'Account is no longer available.' });
    req.user = claims;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const authenticate = async (req, res, next) => {
  const token = getToken(req);

  if (token === null) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  let claims;
  try {
    claims = verifyJwt(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: claims.id },
      select: { id: true }
    });
    if (!user) return res.status(401).json({ error: 'Account is no longer available.' });
    req.user = claims;
    return next();
  } catch (error) {
    return next(error);
  }
};