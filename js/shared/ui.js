// Shared page primitives. Loaded before each portal's own ui.js.

// Toasts need a host. Pages that declare .toast-area in markup get theirs; the
// paper preview has no such markup, so create one on first use instead of
// throwing. Existing hosts are reused unchanged.
function ensureToastHost() {
  let area = document.querySelector('.toast-area');
  if (!area) {
    area = document.createElement('div');
    area.className = 'toast-area';
    document.body.appendChild(area);
  }
  return area;
}

// One toast body shared by every portal. The dismissal delay stays a page-level
// decision: each ui.js passes the duration its page has always used.
function showPortalToast(msg, type, duration) {
  const toast = document.createElement('div');
  toast.className = 'toast ' + (type || 'success');
  toast.textContent = msg;
  ensureToastHost().appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}
