import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { beforeEach } from 'node:test';
import type { WebhookEvent } from '@clerk/express/webhooks';

// Configure test-only signing & Resend secrets BEFORE importing env-cached modules
const TEST_WEBHOOK_SECRET_BYTES = crypto.randomBytes(32);
const TEST_WEBHOOK_SECRET = `whsec_${TEST_WEBHOOK_SECRET_BYTES.toString('base64')}`;
process.env.CLERK_WEBHOOK_SIGNING_SECRET = TEST_WEBHOOK_SECRET;
process.env.RESEND_API_KEY = 're_test_1234567890abcdef';
process.env.RESEND_FROM_EMAIL = 'noreply@ebook-ai.test';

const {
  clearClerkWebhookMemoryCaches,
  getRecentEmailDeliveryStatus,
  handleClerkWebhookRequest,
  processClerkEmailWebhookEvent,
} = await import('../server/services/clerkEmailWebhook.js');
const { formatOtpExpirationCopy, sendClerkOtpEmail } = await import(
  '../server/services/resend.js'
);

function buildSvixHeaders(rawBody: string, svixId: string, timestampSec: number) {
  const toSign = `${svixId}.${timestampSec}.${rawBody}`;
  const sig = crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET_BYTES)
    .update(toSign)
    .digest('base64');
  return {
    'svix-id': svixId,
    'svix-timestamp': String(timestampSec),
    'svix-signature': `v1,${sig}`,
    'content-type': 'application/json',
  };
}

function createMockExpressRes() {
  let statusCode = 200;
  let jsonBody: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      jsonBody = body;
      return this;
    },
  };
  return {
    res: res as unknown as import('express').Response,
    getStatus: () => statusCode,
    getBody: () => jsonBody as Record<string, unknown>,
  };
}

beforeEach(() => {
  clearClerkWebhookMemoryCaches();
});

test('formatOtpExpirationCopy uses Clerk ttl_requested and never fabricates 15 minutes', () => {
  assert.equal(formatOtpExpirationCopy(600), 'This code expires in 10 minutes.');
  assert.equal(formatOtpExpirationCopy(60), 'This code expires in 1 minute.');
  assert.equal(formatOtpExpirationCopy(90), 'This code expires in 1 minute and 30 seconds.');
  assert.equal(formatOtpExpirationCopy(45), 'This code expires in 45 seconds.');

  const fallback = formatOtpExpirationCopy(null);
  assert.equal(fallback, 'This code expires automatically after a short time.');
  assert.equal(fallback.includes('15'), false);
  assert.equal(formatOtpExpirationCopy(undefined).includes('15'), false);
});

test('handleClerkWebhookRequest rejects missing or invalid Svix signatures with 400', async () => {
  const payload = JSON.stringify({
    type: 'email.created',
    data: {
      id: 'email_bad_sig',
      slug: 'verification_code',
      delivered_by_clerk: false,
      to_email_address: 'reader@example.com',
      data: { otp_code: '654321', ttl_requested: 600 },
    },
  });

  const missingHeaders: Record<string, string> = {
    host: 'ebook-ai.test',
    'content-type': 'application/json',
  };
  const mockReqMissing = {
    method: 'POST',
    protocol: 'https',
    originalUrl: '/api/webhooks/clerk',
    url: '/api/webhooks/clerk',
    headers: missingHeaders,
    get(name: string) {
      return missingHeaders[name.toLowerCase()];
    },
    body: Buffer.from(payload, 'utf8'),
  } as unknown as import('express').Request;

  const mockRes1 = createMockExpressRes();
  await handleClerkWebhookRequest(mockReqMissing, mockRes1.res);
  assert.equal(mockRes1.getStatus(), 400);
  assert.match(String(mockRes1.getBody().error), /Invalid Clerk webhook signature/i);

  const nowSec = Math.floor(Date.now() / 1000);
  const badHeaders = buildSvixHeaders(payload, 'msg_bad_1', nowSec);
  badHeaders['svix-signature'] = 'v1,aW52YWxpZHNpZ25hdHVyZQ==';
  const tamperedHeaders: Record<string, string> = { host: 'ebook-ai.test', ...badHeaders };

  const mockReqTampered = {
    method: 'POST',
    protocol: 'https',
    originalUrl: '/api/webhooks/clerk',
    url: '/api/webhooks/clerk',
    headers: tamperedHeaders,
    get(name: string) {
      return tamperedHeaders[name.toLowerCase()];
    },
    body: Buffer.from(payload, 'utf8'),
  } as unknown as import('express').Request;

  const mockRes2 = createMockExpressRes();
  await handleClerkWebhookRequest(mockReqTampered, mockRes2.res);
  assert.equal(mockRes2.getStatus(), 400);
});

test('handleClerkWebhookRequest accepts a validly signed verification_code webhook and sends via Resend without logging OTP', async () => {
  const otp = '739204';
  const payload = JSON.stringify({
    type: 'email.created',
    object: 'event',
    data: {
      id: 'email_signed_1',
      object: 'email',
      slug: 'verification_code',
      delivered_by_clerk: false,
      to_email_address: 'author@example.com',
      data: {
        otp_code: otp,
        ttl_requested: 600,
      },
    },
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const headers = buildSvixHeaders(payload, 'msg_signed_1', nowSec);

  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const logOutputs: string[] = [];
  const fetchCalls: Array<{ url: string; body: string }> = [];

  console.info = (...args: unknown[]) => logOutputs.push(args.map(String).join(' '));
  console.log = (...args: unknown[]) => logOutputs.push(args.map(String).join(' '));
  console.warn = (...args: unknown[]) => logOutputs.push(args.map(String).join(' '));
  console.error = (...args: unknown[]) => logOutputs.push(args.map(String).join(' '));
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({
      url: String(input),
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(JSON.stringify({ id: 're_msg_001' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const signedHeaders: Record<string, string> = { host: 'ebook-ai.test', ...headers };
    const mockReq = {
      method: 'POST',
      protocol: 'https',
      originalUrl: '/api/webhooks/clerk',
      url: '/api/webhooks/clerk',
      headers: signedHeaders,
      get(name: string) {
        return signedHeaders[name.toLowerCase()];
      },
      body: Buffer.from(payload, 'utf8'),
    } as unknown as import('express').Request;

    const mockRes = createMockExpressRes();
    await handleClerkWebhookRequest(mockReq, mockRes.res);

    assert.equal(mockRes.getStatus(), 200);
    assert.equal(mockRes.getBody().delivered, true);
    assert.equal(mockRes.getBody().ttlSeconds, 600);
    assert.equal(mockRes.getBody().providerId, 're_msg_001');
    assert.equal(JSON.stringify(mockRes.getBody()).includes(otp), false);

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails');
    const sentEmailBody = JSON.parse(fetchCalls[0].body) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    assert.equal(sentEmailBody.from, 'noreply@ebook-ai.test');
    assert.deepEqual(sentEmailBody.to, ['author@example.com']);
    assert.match(sentEmailBody.html, /739204/);
    assert.match(sentEmailBody.html, /10 minutes/);
    assert.match(sentEmailBody.text, /739204/);

    for (const line of logOutputs) {
      assert.equal(line.includes(otp), false, 'OTP code must never be logged');
    }

    const recent = getRecentEmailDeliveryStatus('author@example.com');
    assert.ok(recent);
    assert.equal(recent.status, 'sent');
    assert.equal(recent.ttlSeconds, 600);
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('processClerkEmailWebhookEvent handles reset_password_code without ttl_requested', async () => {
  const capturedCalls: Array<{
    to: string;
    code: string;
    ttlRequested?: number | null;
    templateSlug?: string | null;
  }> = [];

  const evt = {
    type: 'email.created',
    data: {
      id: 'email_reset_1',
      slug: 'reset_password_code',
      delivered_by_clerk: false,
      to_email_address: 'reset@example.com',
      data: {
        otp_code: '112233',
      },
    },
  } as unknown as WebhookEvent;

  const res = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_reset_1',
    sendOtpEmail: async (params) => {
      capturedCalls.push(params);
      return { sent: true, status: 'sent', providerId: 're_reset_1' };
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.delivered, true);
  assert.equal(res.body.ttlSeconds, null);
  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0].to, 'reset@example.com');
  assert.equal(capturedCalls[0].code, '112233');
  assert.equal(capturedCalls[0].ttlRequested, null);
  assert.equal(capturedCalls[0].templateSlug, 'reset_password_code');
});

test('processClerkEmailWebhookEvent deduplicates webhook retries after successful send', async () => {
  let sendCount = 0;
  const evt = {
    type: 'email.created',
    data: {
      id: 'email_dup_1',
      slug: 'verification_code',
      delivered_by_clerk: false,
      to_email_address: 'dup@example.com',
      data: { otp_code: '908172', ttl_requested: 600 },
    },
  } as unknown as WebhookEvent;

  const first = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_dup_1',
    sendOtpEmail: async () => {
      sendCount += 1;
      return { sent: true, status: 'sent', providerId: 're_dup_1' };
    },
  });

  const second = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_dup_1',
    sendOtpEmail: async () => {
      sendCount += 1;
      return { sent: true, status: 'sent', providerId: 're_dup_2' };
    },
  });

  assert.equal(first.statusCode, 200);
  assert.equal(first.body.delivered, true);
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.duplicate, true);
  assert.equal(sendCount, 1);
});

test('processClerkEmailWebhookEvent ignores events already delivered by Clerk', async () => {
  let sent = false;
  const evt = {
    type: 'email.created',
    data: {
      id: 'email_clerk_delivered_1',
      slug: 'verification_code',
      delivered_by_clerk: true,
      to_email_address: 'clerk@example.com',
      data: { otp_code: '445566', ttl_requested: 600 },
    },
  } as unknown as WebhookEvent;

  const res = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_clerk_1',
    sendOtpEmail: async () => {
      sent = true;
      return { sent: true, status: 'sent' };
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ignored, 'delivered_by_clerk');
  assert.equal(sent, false);
});

test('processClerkEmailWebhookEvent returns 502 on Resend failure and allows retry', async () => {
  let attempt = 0;
  const evt = {
    type: 'email.created',
    data: {
      id: 'email_retry_1',
      slug: 'verification_code',
      delivered_by_clerk: false,
      to_email_address: 'retry@example.com',
      data: { otp_code: '556677', ttl_requested: 300 },
    },
  } as unknown as WebhookEvent;

  const first = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_retry_1',
    sendOtpEmail: async () => {
      attempt += 1;
      return { sent: false, status: 'failed', errorMessage: 'Resend HTTP 500' };
    },
  });

  assert.equal(first.statusCode, 502);
  assert.equal(getRecentEmailDeliveryStatus('retry@example.com')?.status, 'failed');

  const second = await processClerkEmailWebhookEvent(evt, {
    svixId: 'svix_retry_1',
    sendOtpEmail: async () => {
      attempt += 1;
      return { sent: true, status: 'sent', providerId: 're_retry_ok' };
    },
  });

  assert.equal(second.statusCode, 200);
  assert.equal(second.body.delivered, true);
  assert.equal(attempt, 2);
  assert.equal(getRecentEmailDeliveryStatus('retry@example.com')?.status, 'sent');
});

test('sendClerkOtpEmail renders password reset copy without logging OTP', async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = '';
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = typeof init?.body === 'string' ? init.body : '';
    return new Response(JSON.stringify({ id: 're_pw_reset_1' }), { status: 200 });
  }) as typeof fetch;

  try {
    const res = await sendClerkOtpEmail({
      to: 'writer@example.com',
      code: '818283',
      ttlRequested: null,
      templateSlug: 'reset_password_code',
    });
    assert.equal(res.sent, true);
    const parsed = JSON.parse(capturedBody) as { subject: string; html: string };
    assert.equal(parsed.subject, 'Your Ebook AI password reset code');
    assert.match(parsed.html, /818283/);
    assert.match(parsed.html, /This code expires automatically after a short time\./);
    assert.equal(parsed.html.includes('15 minutes'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
