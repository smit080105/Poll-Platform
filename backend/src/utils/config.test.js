import { describe, expect, it } from '@jest/globals';
import { loadConfig } from './config.js';

const validEnvironment = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/pollwave',
  JWT_SECRET: 'test-secret'
};

describe('startup environment validation', () => {
  it('applies safe defaults and parses comma-separated origins', () => {
    const config = loadConfig({
      ...validEnvironment,
      CLIENT_URL: 'https://poll.example.com,http://localhost:5173',
      PORT: '8080',
      JWT_PREVIOUS_SECRETS: 'older-secret'
    });

    expect(config.PORT).toBe(8080);
    expect(config.clientOrigins).toEqual(['https://poll.example.com', 'http://localhost:5173']);
    expect(config.jwtPreviousSecrets).toEqual(['older-secret']);
    expect(config.AUDIT_LOG_RETENTION_DAYS).toBe(0);
  });

  it('treats blank optional Redis and metrics values as unset', () => {
    const config = loadConfig({
      ...validEnvironment,
      REDIS_URL: '',
      METRICS_TOKEN: ''
    });

    expect(config.REDIS_URL).toBeUndefined();
    expect(config.METRICS_TOKEN).toBeUndefined();
  });

  it.each([
    [{ ...validEnvironment, DATABASE_URL: 'https://example.com/db' }, /DATABASE_URL/],
    [{ ...validEnvironment, PORT: '70000' }, /PORT/],
    [{ ...validEnvironment, CLIENT_URL: 'https://example.com/path' }, /CLIENT_URL/],
    [{ ...validEnvironment, REDIS_URL: 'http://localhost:6379' }, /REDIS_URL/],
    [{ ...validEnvironment, METRICS_TOKEN: 'short' }, /METRICS_TOKEN/]
  ])('rejects invalid environment configuration', (environment, expectedMessage) => {
    expect(() => loadConfig(environment)).toThrow(expectedMessage);
  });
});
