import { describe, expect, it, jest } from '@jest/globals';
import request from 'supertest';

jest.unstable_mockModule('./database.js', () => ({ prisma: {} }));

process.env.CLIENT_URL = 'https://app.example.com';
const { default: app } = await import('./app.js');

describe('CORS', () => {
  it('exposes pagination and dashboard stat headers to allowed cross-origin clients', async () => {
    const response = await request(app)
      .get('/api/openapi.json')
      .set('Origin', 'https://app.example.com');

    expect(response.headers['access-control-allow-origin']).toBe('https://app.example.com');
    const exposed = response.headers['access-control-expose-headers'].split(',');
    expect(exposed).toEqual(expect.arrayContaining([
      'X-Total-Count', 'X-Page', 'X-Page-Size', 'X-Polls-Count', 'X-Active-Polls', 'X-Total-Votes'
    ]));
  });
});
