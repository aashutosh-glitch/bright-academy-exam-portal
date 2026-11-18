import fastifyPkg from 'fastify';
import cookie from '@fastify/cookie';
import { hmacSha256, timingSafeEqual } from './src/utils/security.js';

const Fastify = fastifyPkg.default || fastifyPkg;

// Simple test to verify CSRF behavior
const app = Fastify({
  logger: false
});

await app.register(cookie, { secret: 'test-secret-123456789012345678901234' });

// Mock env for test
const mockEnv = {
  sessionCookieName: 'ba_session',
  sessionSecret: 'test-session-secret-123456789012345678901234',
  cookieSecure: false,
  cookieDomain: undefined
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/csrf',
  '/api/auth/logout',
  '/api/auth/bootstrap-status',
  '/api/auth/student-sections',
  '/api/branding',
  '/api/health'
]);

function csrfTokenForSession(rawToken) {
  return hmacSha256(mockEnv.sessionSecret, `csrf:${rawToken}`);
}

async function validateCsrf(request) {
  if (SAFE_METHODS.has(request.method)) return;
  const path = request.url.split('?')[0];
  if (CSRF_EXEMPT_PATHS.has(path)) return;

  const rawSession = request.cookies?.[mockEnv.sessionCookieName];
  if (!rawSession) return;

  const expected = csrfTokenForSession(rawSession);
  const supplied = String(request.headers['x-csrf-token'] || '');
  if (!supplied || !timingSafeEqual(expected, supplied)) {
    throw new Error('Invalid CSRF token');
  }
}

async function testCsrf() {
  console.log('Testing CSRF validation...\n');
  let pass = 0, fail = 0;

  // Test 1: Safe method (GET) should pass
  console.log('Test 1: GET request (safe method)');
  try {
    const mockReq1 = { method: 'GET', url: '/api/test', cookies: {} };
    await validateCsrf(mockReq1);
    console.log('  PASS: GET allowed\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  // Test 2: Exempt path should pass
  console.log('Test 2: POST to /api/auth/login (exempt)');
  try {
    const mockReq2 = { method: 'POST', url: '/api/auth/login', cookies: {} };
    await validateCsrf(mockReq2);
    console.log('  PASS: Login exempt\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  // Test 3: POST with valid CSRF token
  console.log('Test 3: POST with valid CSRF token');
  try {
    const sessionCookie = 'test-session-token-123';
    const expectedCsrf = csrfTokenForSession(sessionCookie);
    const mockReq3 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: { ba_session: sessionCookie },
      headers: { 'x-csrf-token': expectedCsrf }
    };
    await validateCsrf(mockReq3);
    console.log('  PASS: Valid token accepted\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  // Test 4: POST with invalid CSRF token
  console.log('Test 4: POST with invalid CSRF token');
  try {
    const sessionCookie = 'test-session-token-123';
    const mockReq4 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: { ba_session: sessionCookie },
      headers: { 'x-csrf-token': 'invalid-token' }
    };
    await validateCsrf(mockReq4);
    console.log('  FAIL: Should have rejected invalid token\n');
    fail++;
  } catch (e) {
    if (e.message === 'Invalid CSRF token') {
      console.log('  PASS: Invalid token rejected\n');
      pass++;
    } else {
      console.log('  FAIL:', e.message, '\n');
      fail++;
    }
  }

  // Test 5: POST with missing CSRF token
  console.log('Test 5: POST with missing CSRF token');
  try {
    const sessionCookie = 'test-session-token-123';
    const mockReq5 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: { ba_session: sessionCookie },
      headers: {}
    };
    await validateCsrf(mockReq5);
    console.log('  FAIL: Should have rejected missing token\n');
    fail++;
  } catch (e) {
    if (e.message === 'Invalid CSRF token') {
      console.log('  PASS: Missing token rejected\n');
      pass++;
    } else {
      console.log('  FAIL:', e.message, '\n');
      fail++;
    }
  }

  // Test 6: POST with expired/invalid session cookie (cookie present but invalid)
  console.log('Test 6: POST with session cookie but no valid user (expired session)');
  try {
    const sessionCookie = 'expired-session-token';
    const expectedCsrf = csrfTokenForSession(sessionCookie);
    const mockReq6 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: { ba_session: sessionCookie },
      headers: { 'x-csrf-token': expectedCsrf }
    };
    await validateCsrf(mockReq6);
    console.log('  PASS: CSRF validated even with expired session (cookie present)\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  // Test 7: POST with no session cookie
  console.log('Test 7: POST with no session cookie');
  try {
    const mockReq7 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: {},
      headers: {}
    };
    await validateCsrf(mockReq7);
    console.log('  PASS: No session cookie - CSRF skipped (unauthenticated request)\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  // Test 8: Malformed session cookie
  console.log('Test 8: POST with malformed session cookie');
  try {
    const mockReq8 = { 
      method: 'POST', 
      url: '/api/test', 
      cookies: { ba_session: '' },  // empty cookie
      headers: { 'x-csrf-token': 'anything' }
    };
    await validateCsrf(mockReq8);
    console.log('  PASS: Empty cookie treated as no session\n');
    pass++;
  } catch (e) {
    console.log('  FAIL:', e.message, '\n');
    fail++;
  }

  await app.close();
  console.log(`\n=== Results: ${pass} passed, ${fail} failed ===`);
}

testCsrf().catch(console.error);
