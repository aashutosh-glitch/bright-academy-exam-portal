const ADMIN_THEME_KEY = 'ba_admin_theme_mode';

function setAdminThemeMode(mode) {
  const safeMode = mode === 'dark' ? 'dark' : 'light';
  const root = document.documentElement;
  root.dataset.theme = safeMode;
  if (safeMode === 'dark') {
    root.style.setProperty('--red-50', 'rgba(192, 24, 26, .16)');
    root.style.setProperty('--surface', '#0f172a');
    root.style.setProperty('--text-primary', '#f8fafc');
    root.style.setProperty('--portal-background', '#0f172a');
    root.style.setProperty('--portal-sidebar', '#111827');
    root.style.setProperty('--portal-header', '#111827');
    root.style.setProperty('--portal-card', '#111827');
    root.style.setProperty('--portal-border', '#334155');
  } else {
    root.style.setProperty('--red-50', '#fff5f5');
    root.style.setProperty('--surface', '#f9fafb');
    root.style.setProperty('--text-primary', '#111827');
    root.style.setProperty('--portal-background', '#f9fafb');
    root.style.setProperty('--portal-sidebar', '#ffffff');
    root.style.setProperty('--portal-header', '#ffffff');
    root.style.setProperty('--portal-card', '#ffffff');
    root.style.setProperty('--portal-border', '#e5e7eb');
  }
  updateAdminThemeToggle(safeMode);
}

function applyAdminThemePreference() {
  const preferred = readBrowserStorage('localStorage', ADMIN_THEME_KEY);
  if (preferred) setAdminThemeMode(preferred);
  else updateAdminThemeToggle(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
}

function toggleAdminThemeMode() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  writeBrowserStorage('localStorage', ADMIN_THEME_KEY, next);
  setAdminThemeMode(next);
}

function updateAdminThemeToggle(mode) {
  const label = document.getElementById('adminThemeLabel');
  const icon = document.getElementById('adminThemeIcon');
  if (label) label.textContent = mode === 'dark' ? 'Light Mode' : 'Dark Mode';
  if (icon) {
    if (mode === 'dark') {
      icon.innerHTML = '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>';
    } else {
      icon.innerHTML = '<path d="M12 3a6 6 0 0 0 9 7.5A9 9 0 1 1 12 3z"/>';
    }
  }
}

document.addEventListener('DOMContentLoaded', applyAdminThemePreference);
document.addEventListener('branding:ready', applyAdminThemePreference);
