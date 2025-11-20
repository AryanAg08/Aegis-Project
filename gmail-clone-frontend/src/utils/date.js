// src/utils/date.js
export function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  // simple short format: "Nov 16, 2025 • 17:05"
  const opts = { year: 'numeric', month: 'short', day: 'numeric' };
  return d.toLocaleDateString(undefined, opts) + ' • ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
