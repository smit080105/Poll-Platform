import { beforeEach, describe, it, expect, jest } from '@jest/globals';
import request from 'supertest';

const queryRaw = jest.fn();
const requestLogger = {
  info: jest.fn(),
  error: jest.fn()
};
const logger = {
  child: jest.fn(() => requestLogger)
};

jest.unstable_mockModule('./database.js', () => ({
  prisma: { $queryRaw: queryRaw }
}));
jest.unstable_mockModule('./utils/logger.js', () => ({
  logger,
  logError: jest.fn()
}));

const { default: app } = await import('./app.js');

describe('Health check', () => {
  beforeEach(() => {
    queryRaw.mockReset().mockResolvedValue([{ '?column?': 1 }]);
    requestLogger.info.mockClear();
    requestLogger.error.mockClear();
  });

  it('GET /api/health returns 200 with status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });

  it('returns 503 when the database health check fails', async () => {
    queryRaw.mockRejectedValueOnce(new Error('Database unavailable'));

    const res = await request(app).get('/api/health');

    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ status: 'error', database: 'unreachable' });
    expect(requestLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      'Health check failed'
    );
  });
});

describe('API routing', () => {
  it('serves the OpenAPI contract', async () => {
    const res = await request(app).get('/api/openapi.json');

    expect(res.statusCode).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths).toHaveProperty('/auth/me/export');
    expect(res.body.paths).toHaveProperty('/polls');
  });

  it('protects metrics with the configured bearer token', async () => {
    const previousToken = process.env.METRICS_TOKEN;
    process.env.METRICS_TOKEN = 'metrics-test-token-that-is-long-enough-123456';

    try {
      const denied = await request(app).get('/api/metrics');
      const accepted = await request(app)
        .get('/api/metrics')
        .set('Authorization', `Bearer ${process.env.METRICS_TOKEN}`);
      const prometheus = await request(app)
        .get('/api/metrics/prometheus')
        .set('Authorization', `Bearer ${process.env.METRICS_TOKEN}`);

      expect(denied.statusCode).toBe(401);
      expect(accepted.statusCode).toBe(200);
      expect(accepted.body.requests.totalRequests).toBeGreaterThan(0);
      expect(prometheus.statusCode).toBe(200);
      expect(prometheus.text).toContain('pollwave_http_requests_total');
    } finally {
      if (previousToken === undefined) delete process.env.METRICS_TOKEN;
      else process.env.METRICS_TOKEN = previousToken;
    }
  });

  it('hides metrics in production when no token is configured', async () => {
    const previousToken = process.env.METRICS_TOKEN;
    const previousNodeEnv = process.env.NODE_ENV;
    delete process.env.METRICS_TOKEN;
    process.env.NODE_ENV = 'production';

    try {
      const res = await request(app).get('/api/metrics');
      expect(res.statusCode).toBe(404);
    } finally {
      if (previousToken === undefined) delete process.env.METRICS_TOKEN;
      else process.env.METRICS_TOKEN = previousToken;
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('returns a JSON 404 with a request ID', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({
      error: 'The requested API endpoint was not found.'
    });
    expect(res.body.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});
