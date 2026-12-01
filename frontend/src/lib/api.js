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

export async function callMethod(method, params = {}) {
  const token = getAuthToken();
  const res = await fetch(`/api/method/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'X-Workforce-Token': token } : {}),
    },
    credentials: 'omit',
    body: JSON.stringify(params),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extractFrappeError(json));
  }
  return json.message;
}
