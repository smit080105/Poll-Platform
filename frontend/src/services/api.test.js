import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api, { clearAccessToken, setAccessToken } from './api.js';

// Replace the HTTP adapter so requests are answered in-process.
function useAdapter(handler) {
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push({ url: config.url, authorization: config.headers.Authorization });
    const { status, data } = await handler(config, calls);
    const response = { data, status, statusText: String(status), headers: {}, config };
    if (status >= 200 && status < 300) return response;
    const error = new Error(`Request failed with status code ${status}`);
    error.config = config;
    error.response = response;
    throw error;
  };
  return calls;
}

describe('api client', () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    clearAccessToken();
    localStorage.clear();
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
  });

  it('attaches the in-memory access token without persisting it', async () => {
    const calls = useAdapter(() => ({ status: 200, data: {} }));
    setAccessToken('token-a');

    await api.get('/polls');

    expect(calls[0].authorization).toBe('Bearer token-a');
    expect(localStorage.length).toBe(0);
  });

  it('refreshes once and retries concurrent requests after a 401', async () => {
    setAccessToken('expired');
    const calls = useAdapter((config) => {
      if (config.url === '/auth/refresh') return { status: 200, data: { token: 'fresh' } };
      return config.headers.Authorization === 'Bearer fresh'
        ? { status: 200, data: { ok: config.url } }
        : { status: 401, data: { error: 'Token expired' } };
    });

    const [first, second] = await Promise.all([api.get('/polls/1'), api.get('/polls/2')]);

    expect(first.data).toEqual({ ok: '/polls/1' });
    expect(second.data).toEqual({ ok: '/polls/2' });
    expect(calls.filter((call) => call.url === '/auth/refresh')).toHaveLength(1);
  });

  it('clears the token and rejects when the refresh fails', async () => {
    setAccessToken('expired');
    const calls = useAdapter(() => ({ status: 401, data: { error: 'Unauthorized' } }));

    await expect(api.get('/polls')).rejects.toMatchObject({ response: { status: 401 } });

    calls.length = 0;
    await api.get('/polls').catch(() => {});
    expect(calls[0].authorization).toBeUndefined();
  });
});
