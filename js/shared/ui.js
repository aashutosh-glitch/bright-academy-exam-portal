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

const portalDialogTriggers = new WeakMap();

function rememberPortalDialogTrigger(dialog, trigger) {
  portalDialogTriggers.set(dialog, trigger);
}

function portalTabStops(dialog) {
  return [...dialog.querySelectorAll('a[href], button, input, select, textarea, summary, iframe, video[controls], [contenteditable], [tabindex]')]
    .filter(element => {
      const details = element.closest('details:not([open])');
      return element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert], [aria-hidden="true"]') &&
        element.getClientRects().length && getComputedStyle(element).visibility === 'visible' &&
        (!details || details.firstElementChild === element);
    });
}

function initPortalDialogFocus() {
  const dialogs = [...document.querySelectorAll('.modal-backdrop, #preExamModal, .exam-modal-shell, #reviewShell')];
  if (!dialogs.length) return;
  const shell = document.getElementById('appShell');
  let stack = [];
  let lastFocused = document.activeElement;
  const visible = element => element?.isConnected && !element.closest('[inert]') && element.getClientRects().length;
  const focusFirst = dialog => {
    const target = portalTabStops(dialog)[0];
    if (target) target.focus({ preventScroll: true });
    else {
      dialog.tabIndex = -1;
      dialog.focus({ preventScroll: true });
    }
  };

  // Observe the existing open/close states so each dialog keeps its own rendering and actions.
  const observer = new MutationObserver(() => {
    const previous = stack.at(-1);
    stack = stack.filter(({ dialog }) => dialog.getClientRects().length);
    for (const dialog of dialogs) {
      if (!dialog.getClientRects().length || stack.some(entry => entry.dialog === dialog)) continue;
      stack.push({ dialog, trigger: portalDialogTriggers.get(dialog) || lastFocused });
      portalDialogTriggers.delete(dialog);
    }
    const current = stack.at(-1);
    if (shell) shell.inert = Boolean(current);
    if (current === previous) return;
    if (previous?.dialog.matches('[role="dialog"]')) previous.dialog.removeAttribute('aria-modal');
    if (current?.dialog.matches('[role="dialog"]')) current.dialog.setAttribute('aria-modal', 'true');
    if (document.querySelector('dialog:modal')) return;
    if (previous && !previous.dialog.getClientRects().length && visible(previous.trigger) &&
        !previous.trigger.matches(':disabled') && (!current || current.dialog.contains(previous.trigger))) {
      previous.trigger.focus({ preventScroll: true });
    } else if (current && !current.dialog.contains(document.activeElement) && !current.dialog.inert) {
      focusFirst(current.dialog);
    } else if (!current && previous) {
      document.querySelector('.nav-item.active')?.focus({ preventScroll: true });
    }
  });
  dialogs.forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] }));

  document.addEventListener('pointerdown', event => {
    const control = event.target.closest('button, a[href], [role="button"]');
    if (control) lastFocused = control;
  });
  document.addEventListener('focusin', event => {
    const current = stack.at(-1)?.dialog;
    const owner = dialogs.find(dialog => dialog.contains(event.target));
    if (!owner || owner === current) lastFocused = event.target;
    if (current && !current.inert && current.getClientRects().length && !current.contains(event.target) &&
        !owner && !document.querySelector('dialog:modal')) focusFirst(current);
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || document.querySelector('dialog:modal')) return;
    const dialog = stack.at(-1)?.dialog;
    if (!dialog || dialog.inert || !dialog.getClientRects().length) return;
    if (event.key === 'Escape') {
      const close = dialog.querySelector('.modal-close, [data-dialog-cancel]');
      if (visible(close) && !close.disabled) {
        event.preventDefault();
        close.click();
      }
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = portalTabStops(dialog);
    const active = document.activeElement;
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (!stops.includes(active) || active === edge) {
      event.preventDefault();
      const target = event.shiftKey ? stops.at(-1) : stops[0];
      if (target) target.focus();
      else focusFirst(dialog);
    }
  });
}

globalThis.document?.addEventListener?.('DOMContentLoaded', initPortalDialogFocus);
