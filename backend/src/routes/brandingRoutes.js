import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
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
    heroAlign: 'left',
    cardAlign: 'center'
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

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const imageSchema = z.string()
  .max(1_500_000)
  .refine(value => !value || /^data:image\/(png|jpe?g|webp|svg\+xml);base64,/i.test(value), 'Logo must be PNG, JPG, WEBP, or SVG');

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
    heroAlign: z.enum(['left', 'center', 'right']).default('left'),
    cardAlign: z.enum(['left', 'center', 'right']).default('center')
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
    footerLinkUrl: z.string().url().optional().or(z.literal('')),
    stats: z.array(z.object({
      label: z.string().max(40),
      text: z.string().max(80)
    })).length(3)
  })
});

function mergeBrandSettings(settings={}) {
  return {
    ...defaultBrandSettings,
    ...settings,
    theme: { ...defaultBrandSettings.theme, ...(settings.theme || {}) },
    design: { ...defaultBrandSettings.design, ...(settings.design || {}) },
    login: {
      ...defaultBrandSettings.login,
      ...(settings.login || {}),
      stats: Array.isArray(settings.login?.stats) && settings.login.stats.length === 3
        ? settings.login.stats
        : defaultBrandSettings.login.stats
    }
  };
}

async function loadBrandSettings() {
  const row = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
  return mergeBrandSettings(row?.settings || {});
}

export async function registerBrandingRoutes(app, opts={}) {
  app.get(opts.prefix, async () => ({ branding: await loadBrandSettings() }));

  app.patch(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const current = await loadBrandSettings();
    const body = validate(brandSchema, mergeBrandSettings(request.body || {}));
    const row = await prisma.brandSetting.upsert({
      where: { id: 'default' },
      update: { settings: body, updatedById: request.auth.user.id },
      create: { id: 'default', settings: body, updatedById: request.auth.user.id }
    });
    await audit({ actorId: request.auth.user.id, action: 'BRANDING_UPDATED', entityType: 'BrandSetting', entityId: row.id, request, before: current, after: body });
    return { branding: mergeBrandSettings(row.settings) };
  });
}
