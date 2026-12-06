import { describe, expect, it } from 'vitest';
import nextConfig from '../../../../next.config';

async function globalHeaders() {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === '/(.*)');
  return Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
}

describe('security headers', () => {
  it('keeps the baseline hardening headers', async () => {
    const headers = await globalHeaders();
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it('lets our own pages ask for location (find doctors near me, clinic location)', async () => {
    const policy = (await globalHeaders())['Permissions-Policy'];
    expect(policy).toMatch(/geolocation=\(self\)/);
    expect(policy).toMatch(/camera=\(\)/);
    expect(policy).toMatch(/microphone=\(\)/);
  });
});
