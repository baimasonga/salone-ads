import { describe, expect, it } from 'vitest';
import type express from 'express';
import { clientAddress, userRateLimitKey } from './clientKeys';

const request = (headers: Record<string, string>, ip = '10.0.0.1', userId?: string) =>
  ({ ip, userId, socket: {}, get: (name: string) => headers[name.toLowerCase()] }) as unknown as express.Request;

describe('rate limit client keys', () => {
  it('uses the Cloudflare visitor address only when the deployment trusts it', () => {
    const req = request({ 'cf-connecting-ip': '203.0.113.9' });
    expect(clientAddress(req, { TRUST_CLOUDFLARE_CLIENT_IP: 'true' })).toBe('203.0.113.9');
    expect(clientAddress(req, {})).toBe('10.0.0.1');
  });

  it('ignores a malformed forwarded address', () => {
    expect(clientAddress(request({ 'cf-connecting-ip': 'not-an-ip' }), { TRUST_CLOUDFLARE_CLIENT_IP: 'true' })).toBe('10.0.0.1');
  });

  it('groups an IPv6 visitor by /64', () => {
    const req = request({ 'cf-connecting-ip': '2001:db8:1:2:aaaa:bbbb:cccc:dddd' });
    expect(clientAddress(req, { TRUST_CLOUDFLARE_CLIENT_IP: 'true' })).toBe('2001:db8:1:2');
  });

  it('gives each signed-in account its own budget', () => {
    expect(userRateLimitKey(request({}, '10.0.0.1', 'a'))).toBe('user:a');
    expect(userRateLimitKey(request({}, '10.0.0.1', 'b'))).toBe('user:b');
  });
});
