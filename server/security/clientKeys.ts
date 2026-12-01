import type express from 'express';
import { isIP } from 'node:net';

// Behind Cloudflare Containers every request reaches Express from the
// platform proxy, so req.ip is the same for all visitors and any IP-keyed
// limit becomes one site-wide budget. Cloudflare sets cf-connecting-ip to the
// real visitor address and overwrites any client-supplied value, but the
// header can only be trusted when Cloudflare is the sole way in. The
// container worker sets TRUST_CLOUDFLARE_CLIENT_IP; local and other
// deployments fall back to req.ip.
export function clientAddress(req: express.Request, env: NodeJS.ProcessEnv = process.env): string {
  const forwarded = env.TRUST_CLOUDFLARE_CLIENT_IP === 'true' ? req.get('cf-connecting-ip')?.trim() : undefined;
  const address = forwarded && isIP(forwarded) ? forwarded : req.ip || req.socket?.remoteAddress || 'unknown';
  // One IPv6 visitor usually controls a whole /64, so count it as one client.
  if (isIP(address) !== 6) return address;
  return address.split(':').slice(0, 4).join(':');
}

export function clientRateLimitKey(req: express.Request): string {
  return `ip:${clientAddress(req)}`;
}

// For routes behind requireUser: one budget per account, so neither a shared
// office address nor the proxy address throttles unrelated users.
export function userRateLimitKey(req: express.Request): string {
  const userId = (req as express.Request & { userId?: string }).userId;
  return userId ? `user:${userId}` : clientRateLimitKey(req);
}
