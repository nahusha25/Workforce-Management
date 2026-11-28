export function setCsrfToken(token) {
  if (typeof window !== 'undefined' && token) {
    window.csrf_token = token;
    window.frappe = window.frappe || {};
    window.frappe.csrf_token = token;
  }
}

function getCsrfToken() {
  if (typeof window !== 'undefined') {
    if (window.csrf_token && window.csrf_token !== '{{ csrf_token }}') return window.csrf_token;
    if (window.frappe?.csrf_token && window.frappe.csrf_token !== '{{ csrf_token }}') {
      return window.frappe.csrf_token;
    }
  }
  return '';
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
  const csrf = getCsrfToken();
  const res = await fetch(`/api/method/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-Frappe-CSRF-Token': csrf } : {}),
    },
    credentials: 'include',
    body: JSON.stringify(params),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extractFrappeError(json));
  }
  return json.message;
}
