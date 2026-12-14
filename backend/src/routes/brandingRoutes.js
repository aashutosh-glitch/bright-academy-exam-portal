import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireSuperAdmin } from '../middleware/auth.js';
import { validate, verifyRasterImage } from '../utils/validation.js';
import { audit } from '../utils/audit.js';

export const defaultBrandSettings = {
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
  },
  proctor: {
    maxViolations: env.proctorMaxViolations
  }
};

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const imageSchema = z.string()
  .max(env.maxImageDataBytes)
  .refine(value => !value || /^data:image\/(png|jpe?g|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value),
    'Logo must be a base64 PNG, JPG, WEBP, or SVG image');

const brandSchema = z.object({
  instituteName: z.string().min(2).max(120),
  logoData: imageSchema.optional().default(''),
  theme: z.object({
    mode: z.enum(['light', 'dark']).default('light'),
    primary: colorSchema,
    primaryDark: colorSchema,
    primaryLight: colorSchema,
    surface: colorSchema,
    text: colorSchema,
    portalBackground: colorSchema.default(defaultBrandSettings.theme.portalBackground),
    portalSidebar: colorSchema.default(defaultBrandSettings.theme.portalSidebar),
    portalHeader: colorSchema.default(defaultBrandSettings.theme.portalHeader),
    portalCard: colorSchema.default(defaultBrandSettings.theme.portalCard),
    portalBorder: colorSchema.default(defaultBrandSettings.theme.portalBorder)
  }),
  design: z.object({
    fontFamily: z.enum(['Inter', 'Poppins', 'Roboto', 'Lato', 'Montserrat', 'Merriweather', 'Playfair Display']).default('Inter'),
    textScale: z.enum(['compact', 'normal', 'large']).default('normal'),
    titleWeight: z.enum(['500', '600', '700', '800']).default('700'),
    bodyWeight: z.enum(['400', '500', '600']).default('400'),
    layoutPreset: z.enum(['classic', 'reverse', 'centered', 'hero-card', 'minimal']).default('classic'),
    heroAlign: z.enum(['left', 'center', 'right']).default('left'),
    cardAlign: z.enum(['left', 'center', 'right']).default('center'),
    logoFrame: z.enum(['boxed', 'plain']).default('boxed'),
    logoSize: z.enum(['small', 'medium', 'large']).default('medium'),
    decorationStyle: z.enum(['soft-circles', 'double-orbit', 'diagonal-waves', 'corner-grid', 'none']).default('soft-circles'),
    showHeroLogo: z.boolean().default(true),
    showCardLogo: z.boolean().default(true),
    showEyebrow: z.boolean().default(true),
    showTitle: z.boolean().default(true),
    showSubtitle: z.boolean().default(true),
    showStats: z.boolean().default(true),
    statsLayout: z.enum(['horizontal', 'vertical']).default('horizontal')
  }).default(defaultBrandSettings.design),
  login: z.object({
    eyebrow: z.string().max(120),
    title: z.string().min(2).max(160),
    subtitle: z.string().max(500),
    signInTitle: z.string().min(2).max(120),
    signInSubtitle: z.string().max(220),
    createTitle: z.string().min(2).max(120),
    createSubtitle: z.string().max(220),
    footerLinkText: z.string().max(120),
    footerLinkUrl: z.string().url().regex(/^https?:\/\//i, 'Use an HTTP or HTTPS link').or(z.literal('')).optional(),
    stats: z.array(z.object({
      label: z.string().max(40),
      text: z.string().max(80),
      enabled: z.boolean().default(true)
    })).min(0).max(4)
  }),
  proctor: z.object({
    maxViolations: z.number().int().min(1).max(20).default(defaultBrandSettings.proctor.maxViolations)
  })
});

function normalizeStats(stats) {
  const incoming = Array.isArray(stats) ? stats : defaultBrandSettings.login.stats;
  return [0, 1, 2, 3].map(index => {
    const fallback = defaultBrandSettings.login.stats[index] || { label: '', text: '', enabled: false };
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

function mergeBrandSettings(settings={}) {
  return {
    ...defaultBrandSettings,
    ...settings,
    theme: { ...defaultBrandSettings.theme, ...(settings.theme || {}) },
    design: { ...defaultBrandSettings.design, ...(settings.design || {}) },
    proctor: defaultBrandSettings.proctor,
    login: {
      ...defaultBrandSettings.login,
      ...(settings.login || {}),
      stats: normalizeStats(settings.login?.stats)
    }
  };
}

function mergeBrandSettingsUpdate(current={}, incoming={}) {
  return mergeBrandSettings({
    ...current,
    ...incoming,
    theme: { ...(current.theme || {}), ...(incoming.theme || {}) },
    design: { ...(current.design || {}), ...(incoming.design || {}) },
    login: { ...(current.login || {}), ...(incoming.login || {}) },
    proctor: { ...(current.proctor || {}), ...(incoming.proctor || {}) }
  });
}

async function loadBrandSettings() {
  const row = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
  const settings = mergeBrandSettings(row?.settings || {});
  if (!imageSchema.safeParse(settings.logoData).success) settings.logoData = '';
  if (!brandSchema.shape.login.shape.footerLinkUrl.safeParse(settings.login.footerLinkUrl).success) {
    settings.login.footerLinkUrl = '';
  }
  return brandSchema.parse(settings);
}

export async function registerBrandingRoutes(app, opts={}) {
  const brandingWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };

  app.get(opts.prefix, async () => ({ branding: await loadBrandSettings() }));

  app.patch(opts.prefix, { preHandler: requireSuperAdmin(), config: { rateLimit: brandingWriteRateLimit } }, async (request) => {
    const current = await loadBrandSettings();
    const body = validate(brandSchema, mergeBrandSettingsUpdate(current, request.body || {}));
    if (body.logoData !== current.logoData) await verifyRasterImage(body.logoData);
    // Merge only validated presentation keys, preserving concurrently stored integration settings.
    await prisma.$executeRaw`
      INSERT INTO "BrandSetting" (id, settings, "updatedById", "updatedAt")
      VALUES ('default', ${JSON.stringify(body)}::jsonb, ${request.auth.user.id}, NOW())
      ON CONFLICT (id) DO UPDATE SET settings = "BrandSetting".settings || EXCLUDED.settings,
        "updatedById" = EXCLUDED."updatedById", "updatedAt" = EXCLUDED."updatedAt"
    `;
    await audit({ actorId: request.auth.user.id, action: 'BRANDING_UPDATED', entityType: 'BrandSetting', entityId: 'default', request, before: current, after: body });
    return { branding: body };
  });
}
