// src/api.js
const BASE = 'http://localhost:5000';

async function handleResponse(res) {
  if (res.status === 401) {
    // Not authenticated — redirect to login
    window.location.href = '/login';
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || 'Network error');
  }
  return res.json().catch(() => ({}));
}

export async function fetchJSON(path, opts = {}) {
  const res = await fetch(BASE + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  return handleResponse(res);
}

export async function postJSON(path, body = {}) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return handleResponse(res);
}

// helper to download attachment (streams)
export function attachmentDownloadUrl(emailId, attachmentId) {
  // backend should implement /api/emails/:id/attachments/:attachmentId
  return `${BASE}/api/emails/${emailId}/attachments/${attachmentId}`;
}
