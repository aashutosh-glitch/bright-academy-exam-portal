(function(){
  const defaults = {
    instituteName: 'Bright Academy',
    logoData: '',
    theme: {
      mode: 'light',
      primary: '#C0181A',
      primaryDark: '#a01315',
      primaryLight: '#fff5f5',
      surface: '#f9fafb',
      text: '#111827',
      portalBackground: '#f9fafb',
      portalSidebar: '#ffffff',
      portalHeader: '#ffffff',
      portalCard: '#ffffff',
      portalBorder: '#e5e7eb'
    },
    design: {
      fontFamily: 'Inter',
      textScale: 'normal',
      titleWeight: '700',
      bodyWeight: '400',
      layoutPreset: 'classic',
      heroAlign: 'left',
      cardAlign: 'center',
      logoFrame: 'boxed',
      logoSize: 'medium',
      decorationStyle: 'soft-circles',
      showHeroLogo: true,
      showCardLogo: true,
      showEyebrow: true,
      showTitle: true,
      showSubtitle: true,
      showStats: true,
      statsLayout: 'horizontal'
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
        { label: 'SHA-256', text: 'Submission hashing', enabled: true },
        { label: 'Live', text: 'Proctor dashboard', enabled: true },
        { label: 'Review', text: 'With teacher remarks', enabled: true },
        { label: '', text: '', enabled: false }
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
      design: { ...defaults.design, ...(settings.design || {}) },
      login: {
        ...defaults.login,
        ...(settings.login || {}),
        stats: normalizeStats(settings.login?.stats)
      }
    };
  }

  function setText(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = value || '';
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }

  function normalizeStats(stats) {
    const incoming = Array.isArray(stats) ? stats : defaults.login.stats;
    return [0, 1, 2, 3].map(index => {
      const fallback = defaults.login.stats[index] || { label: '', text: '', enabled: false };
      const stat = incoming[index] || {};
      const label = typeof stat.label === 'string' ? stat.label : fallback.label;
      const text = typeof stat.text === 'string' ? stat.text : fallback.text;
      const hasContent = Boolean(label.trim() || text.trim());
      return {
        label,
        text,
        enabled: typeof stat.enabled === 'boolean' ? stat.enabled : hasContent
      };
    });
  }

  function applyBranding(settings) {
    const brand = merge(settings);
    const root = document.documentElement;
    const themeMode = brand.theme.mode === 'dark' ? 'dark' : 'light';
    const fontMap = {
      Inter: "'Inter', system-ui, sans-serif",
      Poppins: "'Poppins', 'Inter', system-ui, sans-serif",
      Roboto: "'Roboto', 'Inter', system-ui, sans-serif",
      Lato: "'Lato', 'Inter', system-ui, sans-serif",
      Montserrat: "'Montserrat', 'Inter', system-ui, sans-serif",
      Merriweather: "'Merriweather', Georgia, serif",
      'Playfair Display': "'Playfair Display', Georgia, serif"
    };
    root.dataset.theme = themeMode;
    root.dataset.brandLayout = brand.design.layoutPreset || 'classic';
    root.dataset.brandTextScale = brand.design.textScale || 'normal';
    root.dataset.brandHeroAlign = brand.design.heroAlign || 'left';
    root.dataset.brandCardAlign = brand.design.cardAlign || 'center';
    root.dataset.brandLogoFrame = brand.design.logoFrame || 'boxed';
    root.dataset.brandLogoSize = brand.design.logoSize || 'medium';
    root.dataset.brandDecoration = brand.design.decorationStyle || 'soft-circles';
    root.dataset.brandStatsLayout = brand.design.statsLayout || 'horizontal';
    root.style.setProperty('--font-ui', fontMap[brand.design.fontFamily] || fontMap.Inter);
    root.style.setProperty('--brand-title-weight', brand.design.titleWeight || '700');
    root.style.setProperty('--brand-body-weight', brand.design.bodyWeight || '400');
    root.style.setProperty('--red-500', brand.theme.primary);
    root.style.setProperty('--red-600', brand.theme.primaryDark);
    root.style.setProperty('--red-100', brand.theme.primaryLight);
    root.style.setProperty('--red-50', brand.theme.primaryLight);
    root.style.setProperty('--surface', brand.theme.surface);
    root.style.setProperty('--text-primary', brand.theme.text);
    root.style.setProperty('--portal-background', brand.theme.portalBackground || brand.theme.surface);
    root.style.setProperty('--portal-sidebar', brand.theme.portalSidebar || '#ffffff');
    root.style.setProperty('--portal-header', brand.theme.portalHeader || '#ffffff');
    root.style.setProperty('--portal-card', brand.theme.portalCard || '#ffffff');
    root.style.setProperty('--portal-border', brand.theme.portalBorder || '#e5e7eb');
    if (themeMode === 'dark') {
      root.style.setProperty('--portal-background', brand.theme.portalBackground || brand.theme.surface || '#0f172a');
      root.style.setProperty('--portal-sidebar', brand.theme.portalSidebar || '#111827');
      root.style.setProperty('--portal-header', brand.theme.portalHeader || '#111827');
      root.style.setProperty('--portal-card', brand.theme.portalCard || '#111827');
      root.style.setProperty('--portal-border', brand.theme.portalBorder || '#334155');
    }
    document.title = `${brand.instituteName} — Examination Portal`;

    const logoSrc = brand.logoData || 'logo.png?v=20260627';
    document.querySelectorAll('[data-brand-logo]').forEach(img => {
      if (img.tagName !== 'IMG') return;
      img.src = logoSrc;
      img.alt = brand.instituteName;
    });
    document.querySelectorAll('[data-brand-block]').forEach(block => {
      const key = block.dataset.brandBlock;
      const settingKey = `show${key.charAt(0).toUpperCase()}${key.slice(1)}`;
      block.hidden = brand.design[settingKey] === false;
    });

    setText('[data-brand="login-eyebrow"]', brand.login.eyebrow);
    setText('[data-brand="login-title"]', brand.login.title);
    const loginTitle = document.querySelector('[data-brand="login-title"]');
    if (loginTitle) {
      loginTitle.replaceChildren();
      String(brand.login.title || '').split('\n').forEach((line, index) => {
        if (index) loginTitle.append(document.createElement('br'));
        loginTitle.append(document.createTextNode(line.trim()));
      });
    }
    setText('[data-brand="login-subtitle"]', brand.login.subtitle);
    setText('[data-brand="sign-in-title"]', brand.login.signInTitle);
    setText('[data-brand="sign-in-subtitle"]', brand.login.signInSubtitle);
    setText('[data-brand="create-title"]', brand.login.createTitle);
    setText('[data-brand="create-subtitle"]', brand.login.createSubtitle);
    const footerLink = document.querySelector('[data-brand="footer-link"]');
    if (footerLink) {
      footerLink.textContent = brand.login.footerLinkText;
      const url = brand.login.footerLinkUrl;
      footerLink.href = typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '#';
    }
    document.querySelectorAll('[data-brand-stats]').forEach(container => {
      container.innerHTML = (brand.login.stats || []).filter(stat => stat.enabled !== false && (stat.label || stat.text)).map(stat => `<div class="stat-item" data-brand-stat>
        <span class="stat-n" data-brand-stat-label>${escapeHTML(stat.label || '')}</span>
        <span class="stat-l" data-brand-stat-text>${escapeHTML(stat.text || '')}</span>
      </div>`).join('');
    });
    window.Branding.current = brand;
    document.dispatchEvent(new CustomEvent('branding:ready', { detail: brand }));
  }

  async function loadBranding() {
    try {
      const response = await fetch(`${apiBase()}/branding`, { credentials: 'include', cache: 'no-store' });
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
