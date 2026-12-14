import { z } from 'zod/v3';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireSuperAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';
import crypto from 'node:crypto';

const webhookSchema = z.object({
  url: z.string().url().max(500),
  secret: z.string().min(16).max(256),
  events: z.array(z.string().max(80)).min(1).max(20),
  enabled: z.boolean().default(true)
});

const webhookEventTypes = [
  'exam.created',
  'exam.published',
  'exam.updated',
  'exam.deleted',
  'attempt.started',
  'attempt.submitted',
  'attempt.auto_submitted',
  'user.created',
  'user.updated',
  'user.deleted',
  'question.created',
  'question.updated',
  'question.deleted'
];

const blockedAddresses = new BlockList();
for (const [subnet, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]
]) blockedAddresses.addSubnet(subnet, prefix, 'ipv4');
for (const [subnet, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['::ffff:0:0', 96]]) {
  blockedAddresses.addSubnet(subnet, prefix, 'ipv6');
}

async function validateWebhookUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw badRequest('Webhook URL is invalid');
  }
  if (url.username || url.password || (url.protocol !== 'https:' && !(['development', 'test'].includes(env.nodeEnv) && url.protocol === 'http:'))) {
    throw badRequest('Webhook URL must use HTTPS and contain no credentials');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  let addresses;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw badRequest('Webhook hostname could not be resolved');
  }
  if (!addresses.length || addresses.some(({ address, family }) => !isIP(address) || blockedAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6'))) {
    throw badRequest('Webhook URL must resolve only to public IP addresses');
  }
  return { url, hostname, address: addresses[0].address, family: addresses[0].family };
}

function verifyWebhookSignature(payload, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  return crypto.timingSafeEqual(expected, signature);
}

async function deliverWebhook(webhook, event, payload) {
  const body = JSON.stringify({ event, timestamp: new Date().toISOString(), deliveryId: crypto.randomUUID(), data: payload });
  const signature = 'sha256=' + crypto.createHmac('sha256', webhook.secret).update(body).digest('hex');
  
  try {
    const { url, hostname, address, family } = await validateWebhookUrl(webhook.url);
    const client = url.protocol === 'https:' ? https : http;
    return await new Promise((resolve, reject) => {
      const request = client.request(url, {
        method: 'POST',
        agent: false,
        headers: {
          Host: url.host,
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': event,
          'User-Agent': 'BrightAcademy-Webhook/1.0'
        },
        servername: isIP(hostname) ? undefined : hostname,
        lookup: (_name, options, callback) => options?.all
          ? callback(null, [{ address, family }])
          : callback(null, address, family),
        signal: AbortSignal.timeout(10000)
      }, response => {
        response.resume();
        response.on('end', () => resolve(response.statusCode >= 200 && response.statusCode < 300));
        response.on('error', reject);
      });
      request.on('error', reject);
      request.end(body);
    });
  } catch (error) {
    return false;
  }
}

export async function registerWebhookRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };

  // Webhook configuration (stored in BrandSetting for simplicity)
  app.get('/api/webhooks', { preHandler: requireSuperAdmin() }, async (request) => {
    const settings = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
    const webhooks = settings?.settings?.webhooks || [];
    return { webhooks: webhooks.map(w => ({ ...w, secret: '***' })) };
  });

  app.post('/api/webhooks', { preHandler: requireSuperAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(webhookSchema, request.body);
    await validateWebhookUrl(body.url);
    if (!body.events.every(event => webhookEventTypes.includes(event))) {
      throw badRequest('Invalid event types');
    }

    const settings = await prisma.brandSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', settings: { webhooks: [] } },
      update: {}
    });
    const webhooks = settings.settings?.webhooks || [];
    const newWebhook = { ...body, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    webhooks.push(newWebhook);
    await prisma.brandSetting.update({
      where: { id: 'default' },
      data: { settings: { ...settings.settings, webhooks } }
    });
    await audit({ actorId: request.auth.user.id, action: 'WEBHOOK_CREATED', entityType: 'Webhook', entityId: newWebhook.id, request });
    return { webhook: { ...newWebhook, secret: '***' } };
  });

  app.delete('/api/webhooks/:id', { preHandler: requireSuperAdmin() }, async (request) => {
    const settings = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
    if (!settings?.settings?.webhooks) throw notFound('No webhooks configured');
    const webhooks = settings.settings.webhooks.filter(w => w.id !== request.params.id);
    if (webhooks.length === settings.settings.webhooks.length) throw notFound('Webhook not found');
    await prisma.brandSetting.update({
      where: { id: 'default' },
      data: { settings: { ...settings.settings, webhooks } }
    });
    await audit({ actorId: request.auth.user.id, action: 'WEBHOOK_DELETED', entityType: 'Webhook', entityId: request.params.id, request });
    return { ok: true };
  });

  // Incoming webhook endpoint (for external services to call)
  app.post('/api/webhooks/incoming', async (request) => {
    const header = request.headers['x-webhook-signature'];
    const match = typeof header === 'string' && /^(?:sha256=)?([\da-f]{64})$/i.exec(header);
    if (!match) throw forbidden('Invalid webhook signature');
    const signature = Buffer.from(match[1], 'hex');
    const { event, timestamp, deliveryId } = validate(z.object({
      event: z.enum(webhookEventTypes), timestamp: z.string().datetime(), deliveryId: z.string().uuid()
    }), request.body);
    if (request.headers['x-webhook-event'] !== event || Math.abs(Date.now() - Date.parse(timestamp)) > 5 * 60_000) {
      throw forbidden('Invalid or expired webhook delivery');
    }
    const payload = JSON.stringify(request.body);
    if (payload === undefined) throw badRequest('Webhook payload is required');
    
    const settings = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
    const webhooks = settings?.settings?.webhooks || [];
    
    for (const webhook of webhooks) {
      if (webhook.enabled && webhook.events.includes(event)) {
        if (verifyWebhookSignature(payload, signature, webhook.secret)) {
          const id = crypto.createHash('sha256').update(JSON.stringify([webhook.id, deliveryId])).digest('hex');
          await prisma.auditLog.createMany({
            data: [{ id, action: `WEBHOOK_RECEIVED_${event.toUpperCase()}`, entityType: 'Webhook',
              entityId: webhook.id, ipAddress: request.ip, after: { event, verified: true } }],
            skipDuplicates: true
          });
          return { ok: true };
        }
      }
    }
    throw forbidden('Invalid webhook signature');
  });
}

export { deliverWebhook, webhookEventTypes };
