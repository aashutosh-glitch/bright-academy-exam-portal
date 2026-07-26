let brandLogoData = '';
let savedBrandingSnapshot = '';
let savedThemeSettings = {};

function setFieldValue(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value;
}

function setFieldChecked(id, value) {
  const el = document.getElementById(id);
  if (el) el.checked = Boolean(value);
}

async function loadBrandingSettings() {
  const brand = await window.Branding?.load?.() || window.Branding?.current || window.Branding?.defaults;
  fillBrandingForm(brand);
}

function fillBrandingForm(brand) {
  if (!brand) return;
  brandLogoData = brand.logoData || '';
  savedThemeSettings = { ...(brand.theme || {}) };
  document.getElementById('brandInstituteName').value = brand.instituteName || '';
  document.getElementById('brandThemeMode').value = brand.theme?.mode || 'light';
  document.getElementById('brandPrimary').value = brand.theme?.primary || '#C0181A';
  document.getElementById('brandPrimaryDark').value = brand.theme?.primaryDark || '#a01315';
  document.getElementById('brandPrimaryLight').value = brand.theme?.primaryLight || '#fff5f5';
  document.getElementById('brandSurface').value = brand.theme?.surface || '#f9fafb';
  document.getElementById('brandText').value = brand.theme?.text || '#111827';
  document.getElementById('brandFontFamily').value = brand.design?.fontFamily || 'Inter';
  document.getElementById('brandTextScale').value = brand.design?.textScale || 'normal';
  document.getElementById('brandTitleWeight').value = brand.design?.titleWeight || '700';
  document.getElementById('brandBodyWeight').value = brand.design?.bodyWeight || '400';
  setFieldValue('brandLayoutPreset', brand.design?.layoutPreset || 'classic');
  document.getElementById('brandHeroAlign').value = brand.design?.heroAlign || 'left';
  document.getElementById('brandCardAlign').value = brand.design?.cardAlign || 'center';
  setFieldValue('brandLogoFrame', brand.design?.logoFrame || 'boxed');
  setFieldValue('brandLogoSize', brand.design?.logoSize || 'medium');
  setFieldValue('brandDecorationStyle', brand.design?.decorationStyle || 'soft-circles');
  setFieldChecked('brandShowHeroLogo', brand.design?.showHeroLogo !== false);
  setFieldChecked('brandShowCardLogo', brand.design?.showCardLogo !== false);
  setFieldChecked('brandShowEyebrow', brand.design?.showEyebrow !== false);
  setFieldChecked('brandShowTitle', brand.design?.showTitle !== false);
  setFieldChecked('brandShowSubtitle', brand.design?.showSubtitle !== false);
  setFieldChecked('brandShowStats', brand.design?.showStats !== false);
  setFieldValue('brandStatsLayout', brand.design?.statsLayout || 'horizontal');
  document.getElementById('brandEyebrow').value = brand.login?.eyebrow || '';
  document.getElementById('brandTitle').value = brand.login?.title || '';
  document.getElementById('brandSubtitle').value = brand.login?.subtitle || '';
  document.getElementById('brandSignInTitle').value = brand.login?.signInTitle || '';
  document.getElementById('brandSignInSubtitle').value = brand.login?.signInSubtitle || '';
  document.getElementById('brandCreateTitle').value = brand.login?.createTitle || '';
  document.getElementById('brandCreateSubtitle').value = brand.login?.createSubtitle || '';
  document.getElementById('brandFooterText').value = brand.login?.footerLinkText || '';
  document.getElementById('brandFooterUrl').value = brand.login?.footerLinkUrl || '';
  [1, 2, 3, 4].forEach(index => {
    const stat = (brand.login?.stats || [])[index - 1] || {};
    const hasContent = Boolean((stat.label || '').trim() || (stat.text || '').trim());
    setFieldChecked(`brandStat${index}Enabled`, typeof stat.enabled === 'boolean' ? stat.enabled : hasContent);
    setFieldValue(`brandStat${index}Label`, stat.label || '');
    setFieldValue(`brandStat${index}Text`, stat.text || '');
  });
  previewBrandLogo();
  savedBrandingSnapshot = JSON.stringify(brandingPayloadFromForm());
  renderBrandingPreview();
  updateBrandDraftState();
}

function brandingPayloadFromForm() {
  const design = {
    fontFamily: document.getElementById('brandFontFamily').value,
    textScale: document.getElementById('brandTextScale').value,
    titleWeight: document.getElementById('brandTitleWeight').value,
    bodyWeight: document.getElementById('brandBodyWeight').value,
    layoutPreset: document.getElementById('brandLayoutPreset').value,
    heroAlign: document.getElementById('brandHeroAlign').value,
    cardAlign: document.getElementById('brandCardAlign').value,
    logoFrame: document.getElementById('brandLogoFrame').value,
    logoSize: document.getElementById('brandLogoSize').value,
    decorationStyle: document.getElementById('brandDecorationStyle').value,
    showHeroLogo: document.getElementById('brandShowHeroLogo').checked,
    showCardLogo: document.getElementById('brandShowCardLogo').checked,
    showEyebrow: document.getElementById('brandShowEyebrow').checked,
    showTitle: document.getElementById('brandShowTitle').checked,
    showSubtitle: document.getElementById('brandShowSubtitle').checked,
    showStats: document.getElementById('brandShowStats').checked,
    statsLayout: document.getElementById('brandStatsLayout').value
  };
  const stats = [1, 2, 3, 4].map(index => ({
    label: document.getElementById(`brandStat${index}Label`).value.trim(),
    text: document.getElementById(`brandStat${index}Text`).value.trim(),
    enabled: document.getElementById(`brandStat${index}Enabled`)?.checked === true
  }));
  return {
    instituteName: document.getElementById('brandInstituteName').value.trim(),
    logoData: brandLogoData,
    theme: {
      ...savedThemeSettings,
      mode: document.getElementById('brandThemeMode').value,
      primary: document.getElementById('brandPrimary').value,
      primaryDark: document.getElementById('brandPrimaryDark').value,
      primaryLight: document.getElementById('brandPrimaryLight').value,
      surface: document.getElementById('brandSurface').value,
      text: document.getElementById('brandText').value
    },
    design,
    login: {
      eyebrow: document.getElementById('brandEyebrow').value.trim(),
      title: document.getElementById('brandTitle').value.trim(),
      subtitle: document.getElementById('brandSubtitle').value.trim(),
      signInTitle: document.getElementById('brandSignInTitle').value.trim(),
      signInSubtitle: document.getElementById('brandSignInSubtitle').value.trim(),
      createTitle: document.getElementById('brandCreateTitle').value.trim(),
      createSubtitle: document.getElementById('brandCreateSubtitle').value.trim(),
      footerLinkText: document.getElementById('brandFooterText').value.trim(),
      footerLinkUrl: document.getElementById('brandFooterUrl').value.trim(),
      stats
    }
  };
}

function syncHighlightEnabledFromText(input) {
  const match = input?.id?.match(/^brandStat([1-4])(Label|Text)$/);
  if (!match || !input.value.trim()) return;
  setFieldChecked(`brandStat${match[1]}Enabled`, true);
}

function handleBrandLogoFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp|svg\+xml)$/i.test(file.type)) {
    showToast('Logo must be PNG, JPG, WEBP, or SVG.', 'error');
    return;
  }
  if (file.size > 1_500_000) {
    showToast('Logo must be under 1.5 MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    brandLogoData = String(reader.result || '');
    previewBrandLogo();
    previewBrandingSettings();
  };
  reader.onerror = () => showToast('Could not read logo file.', 'error');
  reader.readAsDataURL(file);
}

function clearBrandLogo() {
  brandLogoData = '';
  previewBrandLogo();
  previewBrandingSettings();
}

function previewBrandLogo() {
  const preview = document.getElementById('brandLogoPreview');
  if (preview) preview.src = brandLogoData || 'logo.png?v=20260627';
}

function previewBrandingSettings() {
  renderBrandingPreview();
  updateBrandDraftState();
}

async function pickBrandColor(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (!window.EyeDropper) {
    input.click();
    showToast('Screen color picker is not supported in this browser. Use the color field instead.', 'warning');
    return;
  }
  try {
    const picker = new EyeDropper();
    const result = await picker.open();
    if (!/^#[0-9a-f]{6}$/i.test(result.sRGBHex || '')) return;
    input.value = result.sRGBHex.toLowerCase();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch(e) {
    if (!String(e?.name || '').includes('Abort')) {
      showToast('Could not pick that color. Try the color field instead.', 'error');
    }
  }
}

function renderBrandingPreview() {
  if (!document.getElementById('brandingPreviewDevice')) return;
  const brand = brandingPayloadFromForm();
  const logoSrc = brand.logoData || 'logo.png?v=20260627';
  const mode = brand.theme.mode === 'dark' ? 'dark' : 'light';
  const device = document.getElementById('brandingPreviewDevice');
  const fontMap = {
    Inter: "'Inter', system-ui, sans-serif",
    Poppins: "'Poppins', 'Inter', system-ui, sans-serif",
    Roboto: "'Roboto', 'Inter', system-ui, sans-serif",
    Lato: "'Lato', 'Inter', system-ui, sans-serif",
    Montserrat: "'Montserrat', 'Inter', system-ui, sans-serif",
    Merriweather: "'Merriweather', Georgia, serif",
    'Playfair Display': "'Playfair Display', Georgia, serif"
  };
  device.dataset.previewTheme = mode;
  device.dataset.previewLayout = brand.design.layoutPreset;
  device.dataset.previewTextScale = brand.design.textScale;
  device.dataset.previewHeroAlign = brand.design.heroAlign;
  device.dataset.previewCardAlign = brand.design.cardAlign;
  device.dataset.previewLogoFrame = brand.design.logoFrame;
  device.dataset.previewLogoSize = brand.design.logoSize;
  device.dataset.previewDecoration = brand.design.decorationStyle || 'soft-circles';
  device.dataset.previewStatsLayout = brand.design.statsLayout;
  device.style.setProperty('--preview-primary', brand.theme.primary);
  device.style.setProperty('--preview-primary-dark', brand.theme.primaryDark);
  device.style.setProperty('--preview-primary-light', brand.theme.primaryLight);
  device.style.setProperty('--preview-surface', mode === 'dark' ? '#0f172a' : brand.theme.surface);
  device.style.setProperty('--preview-text', mode === 'dark' ? '#f8fafc' : brand.theme.text);
  device.style.setProperty('--preview-card', mode === 'dark' ? '#111827' : '#ffffff');
  device.style.setProperty('--preview-border', mode === 'dark' ? '#334155' : '#e5e7eb');
  device.style.setProperty('--preview-font', fontMap[brand.design.fontFamily] || fontMap.Inter);
  device.style.setProperty('--preview-title-weight', brand.design.titleWeight);
  device.style.setProperty('--preview-body-weight', brand.design.bodyWeight);

  setPreviewImage('previewLogoHero', logoSrc, brand.instituteName);
  setPreviewImage('previewLogoCard', logoSrc, brand.instituteName);
  setPreviewText('previewEyebrow', brand.login.eyebrow);
  const title = document.getElementById('previewTitle');
  if (title) title.innerHTML = escapeHTML(brand.login.title || '').split('\n').join('<br>');
  setPreviewText('previewSubtitle', brand.login.subtitle);
  setPreviewText('previewSignInTitle', brand.login.signInTitle);
  setPreviewText('previewSignInSubtitle', brand.login.signInSubtitle);
  setPreviewText('previewDomainRule', 'Only @gmail.com accounts are permitted');
  setPreviewText('previewFooterPolicy', 'By signing in you agree to the Examination Policy &');
  setPreviewText('previewFooter', brand.login.footerLinkText);

  const stats = document.getElementById('previewStats');
  if (stats) {
    stats.hidden = brand.design.showStats === false;
    stats.innerHTML = (brand.login.stats || []).filter(stat => stat.enabled !== false && (stat.label || stat.text)).map(stat => `<div>
      <strong>${escapeHTML(stat.label || '')}</strong>
      <span>${escapeHTML(stat.text || '')}</span>
    </div>`).join('');
  }
  setPreviewHidden('previewLogoHero', brand.design.showHeroLogo === false, '.branding-preview-logo-wrap');
  setPreviewHidden('previewLogoCard', brand.design.showCardLogo === false);
  setPreviewHidden('previewEyebrow', brand.design.showEyebrow === false);
  setPreviewHidden('previewTitle', brand.design.showTitle === false);
  setPreviewHidden('previewSubtitle', brand.design.showSubtitle === false);
}

function setPreviewText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value || '';
}

function setPreviewImage(id, src, alt) {
  const img = document.getElementById(id);
  if (!img) return;
  img.src = src;
  img.alt = alt || 'Logo';
}

function setPreviewHidden(id, hidden, closestSelector='') {
  const el = document.getElementById(id);
  const target = closestSelector ? el?.closest(closestSelector) : el;
  if (target) target.hidden = Boolean(hidden);
}

function showBrandingPanel(panel, tab) {
  document.querySelectorAll('[data-brand-panel]').forEach(el => {
    el.classList.toggle('active', el.dataset.brandPanel === panel);
  });
  document.querySelectorAll('[data-brand-tab]').forEach(el => {
    el.classList.toggle('active', el === tab || el.dataset.brandTab === panel);
  });
  localStorage.setItem('baBrandingPanel', panel);
}

function updateBrandDraftState() {
  const badge = document.getElementById('brandDraftBadge');
  if (!badge) return;
  const hasChanges = savedBrandingSnapshot !== JSON.stringify(brandingPayloadFromForm());
  badge.textContent = hasChanges ? 'Unsaved draft' : 'Saved';
  badge.className = hasChanges ? 'badge badge-blue' : 'badge badge-grey';
}

async function saveBrandingSettings() {
  return runAdminActionOnce('branding:save', saveBrandingSettingsUnlocked, {
    buttonSelector: '#saveBrandingBtn',
    busyText: 'Saving...'
  });
}

async function saveBrandingSettingsUnlocked() {
  const saveBtn = document.getElementById('saveBrandingBtn');
  const originalLabel = saveBtn?.textContent || 'Save Branding';
  try {
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
    }
    const result = await window.BrightAPI.saveBranding(brandingPayloadFromForm());
    window.Branding?.apply(result.branding);
    fillBrandingForm(result.branding);
    savedBrandingSnapshot = JSON.stringify(brandingPayloadFromForm());
    renderBrandingPreview();
    updateBrandDraftState();
    showToast('Branding saved and applied.', 'success');
  } catch(e) {
    showToast(e.message || 'Could not save branding settings.', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = originalLabel;
    }
  }
}

function setBrandingPreviewPosition(value) {
  const studio = document.querySelector('.branding-studio');
  const normalized = value === 'inline' ? 'below' : value;
  const mode = ['side', 'below'].includes(normalized) ? normalized : 'side';
  const select = document.getElementById('brandingPreviewPosition');
  if (studio) studio.dataset.previewPosition = mode;
  if (select && select.value !== mode) select.value = mode;
  localStorage.setItem('baBrandingPreviewPosition', mode);
}

document.addEventListener('branding:ready', event => {
  if (document.getElementById('brandInstituteName')) fillBrandingForm(event.detail);
});

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('brandInstituteName')) {
    const previewMode = localStorage.getItem('baBrandingPreviewPosition') || 'side';
    const activePanel = localStorage.getItem('baBrandingPanel') || 'template';
    const previewSelect = document.getElementById('brandingPreviewPosition');
    if (previewSelect) previewSelect.value = previewMode;
    setBrandingPreviewPosition(previewMode);
    showBrandingPanel(activePanel, document.querySelector(`[data-brand-tab="${activePanel}"]`));
    loadBrandingSettings();
  }
});

document.addEventListener('input', event => {
  if (event.target?.id?.startsWith('brand')) {
    syncHighlightEnabledFromText(event.target);
    previewBrandingSettings();
  }
});

document.addEventListener('change', event => {
  if (event.target?.id?.startsWith('brand')) {
    syncHighlightEnabledFromText(event.target);
    previewBrandingSettings();
  }
});
