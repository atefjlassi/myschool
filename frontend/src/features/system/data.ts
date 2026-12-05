import 'server-only';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type SystemInfo = components['schemas']['SystemInfo'];

/** `GET /api/v1/system/info` — never cached: always reflects the running backend. */
export async function getSystemInfo(): Promise<SystemInfo> {
  const { data, response } = await api().GET('/api/v1/system/info', {
    cache: 'no-store',
  });
  // The contract declares no error responses, so check the HTTP status rather than `error`.
  if (!response.ok || !data) {
    throw new Error(`GET /api/v1/system/info failed with HTTP ${response.status}`);
  }
  return data;
}
