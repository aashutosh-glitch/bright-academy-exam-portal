// Bright Academy — frontend API bridge
// Backend-only bridge for the examination portal.

const BA_API_BASE = (window.BRIGHT_CONFIG?.apiBase || `${window.location.origin}/api`).replace(/\/$/, '');
const BA_HEALTH_URL = BA_API_BASE.replace(/\/api$/, '/health');
let csrfToken = '';

function isUnsafeMethod(method) {
  return !['GET', 'HEAD', 'OPTIONS'].includes(String(method || 'GET').toUpperCase());
}

function csrfExemptPath(path) {
  return ['/auth/login', '/auth/register', '/auth/verify-email', '/auth/resend-verification'].includes(path.split('?')[0]);
}

async function getCsrfToken(signal) {
  if (csrfToken) return csrfToken;
  const response = await fetch(`${BA_API_BASE}/auth/csrf`, { credentials: 'include', signal });
  const data = await readApiResponse(response);
  if (!response.ok) {
    const error = new Error(data?.error?.message || 'Could not prepare secure request.');
    error.status = response.status;
    throw error;
  }
  csrfToken = data.csrfToken || '';
  return csrfToken;
}

async function readApiResponse(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    if (response.ok) throw error;
    return null;
  }
}

async function apiRequest(path, { onResponse, headers, ...options }={}) {
  const hasBody = options.body !== undefined && options.body !== null;
  const method = String(options.method || 'GET').toUpperCase();
  const needsCsrf = isUnsafeMethod(method) && !csrfExemptPath(path);
  const secureHeaders = needsCsrf ? { 'X-CSRF-Token': await getCsrfToken(options.signal) } : {};
  const response = await fetch(`${BA_API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
      ...secureHeaders
    },
    ...options,
    body: hasBody && typeof options.body !== 'string'
      ? JSON.stringify(options.body)
      : options.body
  });

  onResponse?.(response);
  const data = await readApiResponse(response);
  if (!response.ok) {
    if (response.status === 403 && data?.error?.message?.toLowerCase().includes('csrf')) csrfToken = '';
    const message = data?.error?.message || `API request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function apiAvailable() {
  try {
    const response = await fetch(BA_HEALTH_URL, { credentials: 'include' });
    if (!response.ok) return false;
    const health = await response.json();
    return Boolean(health.ok);
  } catch(e) {
    return false;
  }
}

async function apiAuthenticated() {
  if (!await apiAvailable()) return false;
  try {
    const result = await apiRequest('/auth/me');
    return Boolean(result?.user);
  } catch(e) {
    return false;
  }
}

// No more localStorage token storage - using HttpOnly cookies
