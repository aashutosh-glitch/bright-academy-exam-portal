let brandLogoData = '';

async function loadBrandingSettings() {
  const brand = window.Branding?.current || window.Branding?.defaults;
  fillBrandingForm(brand);
}

function fillBrandingForm(brand) {
  if (!brand) return;
  brandLogoData = brand.logoData || '';
  document.getElementById('brandInstituteName').value = brand.instituteName || '';
  document.getElementById('brandPrimary').value = brand.theme?.primary || '#C0181A';
  document.getElementById('brandPrimaryDark').value = brand.theme?.primaryDark || '#a01315';
  document.getElementById('brandPrimaryLight').value = brand.theme?.primaryLight || '#fff5f5';
  document.getElementById('brandSurface').value = brand.theme?.surface || '#f9fafb';
  document.getElementById('brandText').value = brand.theme?.text || '#111827';
  document.getElementById('brandEyebrow').value = brand.login?.eyebrow || '';
  document.getElementById('brandTitle').value = brand.login?.title || '';
  document.getElementById('brandSubtitle').value = brand.login?.subtitle || '';
  document.getElementById('brandSignInTitle').value = brand.login?.signInTitle || '';
  document.getElementById('brandSignInSubtitle').value = brand.login?.signInSubtitle || '';
  document.getElementById('brandCreateTitle').value = brand.login?.createTitle || '';
  document.getElementById('brandCreateSubtitle').value = brand.login?.createSubtitle || '';
  document.getElementById('brandFooterText').value = brand.login?.footerLinkText || '';
  document.getElementById('brandFooterUrl').value = brand.login?.footerLinkUrl || '';
  (brand.login?.stats || []).forEach((stat, index) => {
    document.getElementById(`brandStat${index + 1}Label`).value = stat.label || '';
    document.getElementById(`brandStat${index + 1}Text`).value = stat.text || '';
  });
  previewBrandLogo();
}

function brandingPayloadFromForm() {
  return {
    instituteName: document.getElementById('brandInstituteName').value.trim(),
    logoData: brandLogoData,
    theme: {
      primary: document.getElementById('brandPrimary').value,
      primaryDark: document.getElementById('brandPrimaryDark').value,
      primaryLight: document.getElementById('brandPrimaryLight').value,
      surface: document.getElementById('brandSurface').value,
      text: document.getElementById('brandText').value
    },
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
      stats: [1, 2, 3].map(index => ({
        label: document.getElementById(`brandStat${index}Label`).value.trim(),
        text: document.getElementById(`brandStat${index}Text`).value.trim()
      }))
    }
  };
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
  window.Branding?.apply(brandingPayloadFromForm());
}

async function saveBrandingSettings() {
  try {
    const result = await window.BrightAPI.saveBranding(brandingPayloadFromForm());
    window.Branding?.apply(result.branding);
    fillBrandingForm(result.branding);
    showToast('Branding settings saved.', 'success');
  } catch(e) {
    showToast(e.message || 'Could not save branding settings.', 'error');
  }
}

document.addEventListener('branding:ready', event => {
  if (document.getElementById('brandInstituteName')) fillBrandingForm(event.detail);
});

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('brandInstituteName')) loadBrandingSettings();
});

document.addEventListener('input', event => {
  if (event.target?.id?.startsWith('brand')) previewBrandingSettings();
});
