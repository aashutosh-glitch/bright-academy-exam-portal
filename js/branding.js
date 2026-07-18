(function(){
  const defaults = {
    instituteName: 'Bright Academy',
    logoData: '',
    theme: {
      primary: '#C0181A',
      primaryDark: '#a01315',
      primaryLight: '#fff5f5',
      surface: '#f9fafb',
      text: '#111827'
    },
    login: {
      eyebrow: 'Secure · Proctored · Verifiable',
      title: 'Excellence in\nacademic evaluation.',
      subtitle: "Bright Academy's secure examination platform. Server-authoritative timing, cryptographic submission integrity, and real-time proctoring — built for high-stakes assessments.",
      signInTitle: 'Sign in to your portal',
      signInSubtitle: 'Use your Gmail account to continue.',
      createTitle: 'Create Bright Academy ID',
      createSubtitle: 'Register a student account for the examination portal.',
      footerLinkText: 'brightacademy.edu.np',
      footerLinkUrl: 'https://brightacademy.edu.np',
      stats: [
        { label: 'SHA-256', text: 'Submission hashing' },
        { label: 'Live', text: 'Proctor dashboard' },
        { label: 'Review', text: 'With teacher remarks' }
      ]
    }
  };

  function apiBase() {
    return (window.BRIGHT_CONFIG?.apiBase || `${window.location.origin}/api`).replace(/\/$/, '');
  }

  function merge(settings={}) {
    return {
      ...defaults,
      ...settings,
      theme: { ...defaults.theme, ...(settings.theme || {}) },
      login: {
        ...defaults.login,
        ...(settings.login || {}),
        stats: Array.isArray(settings.login?.stats) && settings.login.stats.length === 3 ? settings.login.stats : defaults.login.stats
      }
    };
  }

  function setText(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = value || '';
  }

  function applyBranding(settings) {
    const brand = merge(settings);
    const root = document.documentElement;
    root.style.setProperty('--red-500', brand.theme.primary);
    root.style.setProperty('--red-600', brand.theme.primaryDark);
    root.style.setProperty('--red-50', brand.theme.primaryLight);
    root.style.setProperty('--surface', brand.theme.surface);
    root.style.setProperty('--text-primary', brand.theme.text);
    document.title = `${brand.instituteName} — Examination Portal`;

    const logoSrc = brand.logoData || 'logo.png?v=20260627';
    document.querySelectorAll('[data-brand-logo]').forEach(img => {
      img.src = logoSrc;
      img.alt = brand.instituteName;
    });

    setText('[data-brand="login-eyebrow"]', brand.login.eyebrow);
    setText('[data-brand="login-title"]', brand.login.title);
    const loginTitle = document.querySelector('[data-brand="login-title"]');
    if (loginTitle) loginTitle.innerHTML = String(brand.login.title || '').split('\n').map(line => line.trim()).join('<br>');
    setText('[data-brand="login-subtitle"]', brand.login.subtitle);
    setText('[data-brand="sign-in-title"]', brand.login.signInTitle);
    setText('[data-brand="sign-in-subtitle"]', brand.login.signInSubtitle);
    setText('[data-brand="create-title"]', brand.login.createTitle);
    setText('[data-brand="create-subtitle"]', brand.login.createSubtitle);
    const footerLink = document.querySelector('[data-brand="footer-link"]');
    if (footerLink) {
      footerLink.textContent = brand.login.footerLinkText;
      footerLink.href = brand.login.footerLinkUrl || '#';
    }
    document.querySelectorAll('[data-brand-stat]').forEach((item, index) => {
      const stat = brand.login.stats[index] || {};
      item.querySelector('[data-brand-stat-label]').textContent = stat.label || '';
      item.querySelector('[data-brand-stat-text]').textContent = stat.text || '';
    });
    window.Branding.current = brand;
    document.dispatchEvent(new CustomEvent('branding:ready', { detail: brand }));
  }

  async function loadBranding() {
    try {
      const response = await fetch(`${apiBase()}/branding`, { credentials: 'include' });
      const data = response.ok ? await response.json() : {};
      applyBranding(data.branding || defaults);
      return window.Branding.current;
    } catch(e) {
      applyBranding(defaults);
      return defaults;
    }
  }

  window.Branding = { defaults, apply: applyBranding, load: loadBranding, current: merge(defaults) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadBranding);
  else loadBranding();
})();
