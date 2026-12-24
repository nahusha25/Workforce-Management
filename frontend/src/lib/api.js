const TOKEN_STORAGE_KEY = 'wf_auth_token';

export function getAuthToken() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  setAuthToken('');
}

export function setCsrfToken(token) {
  if (typeof window !== 'undefined' && token) {
    window.csrf_token = token;
    window.frappe = window.frappe || {};
    window.frappe.csrf_token = token;
  }
}

function extractFrappeError(data) {
  if (data?._server_messages) {
    try {
      const msgs = JSON.parse(data._server_messages);
      const first = JSON.parse(msgs[0]);
      if (first?.message) return first.message.replace(/<[^>]+>/g, '');
    } catch {
      // ignore parse error
    }
  }
  if (data?.exception) {
    return String(data.exception).split(':').slice(1).join(':').trim() || data.exception;
  }
  return data?.message || 'Request failed';
}

// A stale token would make the server reject these before they run
const PUBLIC_METHODS = new Set([
  'workforce_management.auth.wf_login',
  'workforce_management.auth.wf_verify_otp',
  'workforce_management.api.auth.request_mobile_otp',
]);

export const SESSION_EXPIRED_EVENT = 'wf:session-expired';

export async function callMethod(method, params = {}) {
  const token = PUBLIC_METHODS.has(method) ? '' : getAuthToken();
  let res;
  try {
    res = await fetch(`/api/method/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-Workforce-Token': token } : {}),
      },
      credentials: 'omit',
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(extractFrappeError(json));
    err.status = res.status;
    // Ignore late failures from a session that has already been replaced
    if (res.status === 401 && token && token === getAuthToken()) {
      clearAuthToken();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw err;
  }
  return json.message;
}
