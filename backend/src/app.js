import express from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { prisma } from './database.js';
import authRoutes from './routes/auth.js';
import pollRoutes from './routes/polls.js';
import voteRoutes from './routes/votes.js';
import { logger } from './utils/logger.js';
import { getRateLimitStore } from './utils/rateLimitStore.js';
import { getPrometheusMetrics, getRequestMetrics, recordRequestMetric } from './utils/requestMetrics.js';

const app = express();
const openApiDocument = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'));

const canReadMetrics = (req) => {
  const expectedToken = process.env.METRICS_TOKEN;
  if (!expectedToken) return process.env.NODE_ENV !== 'production';

  const suppliedToken = req.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const supplied = Buffer.from(suppliedToken);
  const expected = Buffer.from(expectedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};

// Required for correct client IPs behind the reverse proxy (affects rate limiting).
app.set('trust proxy', 1);
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  credentials: true,
  // Let cross-origin clients (VITE_API_URL deployments) read pagination/stat headers.
  exposedHeaders: [
    'X-Request-Id',
    'X-Total-Count',
    'X-Page',
    'X-Page-Size',
    'X-Polls-Count',
    'X-Active-Polls',
    'X-Total-Votes'
  ]
}));
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", ...allowedOrigins]
    }
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use(compression());
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: getRateLimitStore(),
  message: { error: 'Too many requests. Please try again later.' }
}));
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  req.id = requestId;
  req.log = logger.child({ requestId });
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    const route = req.route?.path
      ? `${req.baseUrl}${req.route.path}`
      : 'NOT_FOUND';
    const responseTimeMs = Math.round(performance.now() - startedAt);
    recordRequestMetric({
      method: req.method,
      route,
      statusCode: res.statusCode,
      responseTimeMs
    });
    req.log.info({
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      responseTimeMs
    }, 'HTTP request completed');
  });
  next();
});
app.use(express.json({ limit: '32kb' }));

app.use('/api/auth', authRoutes);
app.use('/api/polls', pollRoutes);
app.use('/api/votes', voteRoutes);

app.get('/api/openapi.json', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(openApiDocument);
});

app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch (err) {
    req.log.error({ err }, 'Health check failed');
    res.status(503).json({ status: 'error', database: 'unreachable', timestamp: new Date().toISOString() });
  }
});

app.get('/api/metrics', (req, res) => {
  if (!canReadMetrics(req)) {
    return res.status(process.env.NODE_ENV === 'production' && !process.env.METRICS_TOKEN ? 404 : 401)
      .json({ error: 'Metrics access is not available.' });
  }

  const memory = process.memoryUsage();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    uptimeSeconds: Math.round(process.uptime()),
    pid: process.pid,
    node: process.version,
    memory: {
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
      heapTotalBytes: memory.heapTotal
    },
    requests: getRequestMetrics(),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/metrics/prometheus', (req, res) => {
  if (!canReadMetrics(req)) {
    return res.status(process.env.NODE_ENV === 'production' && !process.env.METRICS_TOKEN ? 404 : 401)
      .json({ error: 'Metrics access is not available.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  res.type('text/plain; version=0.0.4; charset=utf-8').send(getPrometheusMetrics());
});

app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'The requested API endpoint was not found.',
    requestId: req.id
  });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const statusCode = error.statusCode || error.status || 500;
  req.log?.error({ err: error, statusCode }, 'Unhandled application error');
  res.status(statusCode).json({
    error: statusCode >= 500
      ? 'An unexpected server error occurred.'
      : error.message || 'Request could not be completed.',
    requestId: req.id
  });
});

export default app;
