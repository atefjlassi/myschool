// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getSystemInfo', () => {
  beforeEach(() => {
    vi.resetModules(); // fresh lazily-created client per test
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('calls GET /api/v1/system/info on BACKEND_URL and returns the body', async () => {
    const info = { name: 'myschool-backend', version: '1.2.3', buildTime: '2026-12-05T00:00:00Z' };
    fetchMock.mockResolvedValueOnce(json(info));
    const { getSystemInfo } = await import('./data');

    await expect(getSystemInfo()).resolves.toEqual(info);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.method).toBe('GET');
    expect(request.url).toBe('http://backend.test/api/v1/system/info');
  });

  it('throws when the backend answers with an error status', async () => {
    fetchMock.mockResolvedValueOnce(json({ title: 'Internal Server Error' }, 500));
    const { getSystemInfo } = await import('./data');

    await expect(getSystemInfo()).rejects.toThrow('HTTP 500');
  });

  it('throws when the backend is unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const { getSystemInfo } = await import('./data');

    await expect(getSystemInfo()).rejects.toThrow('fetch failed');
  });

  it('fails clearly when BACKEND_URL is missing', async () => {
    vi.stubEnv('BACKEND_URL', '');
    const { getSystemInfo } = await import('./data');

    await expect(getSystemInfo()).rejects.toThrow('BACKEND_URL is not set');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
