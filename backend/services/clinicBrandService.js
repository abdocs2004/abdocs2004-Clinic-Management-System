import { getSetting, setSetting } from './settingsService.js';
import { getLogoDataUri, setLogoOverride } from '../config/brand.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

// شعار المركز: يُرفع من الأدمن (بيانات العيادة) ويُطبَّق على كل المستندات والواجهات.
const MAX_BYTES = 1.5 * 1024 * 1024;

function detectMime(buf) {
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

export async function loadLogo() {
  const stored = await getSetting('clinic.logo', null);
  if (stored?.data) {
    setLogoOverride(`data:${stored.mime};base64,${stored.data}`);
    return stored;
  }
  setLogoOverride(null);
  return null;
}

export async function getLogoFile() {
  const stored = await loadLogo();
  if (stored) return { mime: stored.mime, buffer: Buffer.from(stored.data, 'base64'), updatedAt: stored.updatedAt };
  const uri = getLogoDataUri();
  const m = /^data:(.+?);base64,(.*)$/.exec(uri);
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64'), updatedAt: null };
}

export async function saveLogo(file, user) {
  if (!file?.buffer?.length) throw new ApiError(400, 'اختر ملف صورة');
  if (file.buffer.length > MAX_BYTES) throw new ApiError(400, 'حجم الصورة يجب ألا يتجاوز 1.5 ميجابايت');
  const mime = detectMime(file.buffer);
  if (!mime) throw new ApiError(400, 'الصيغة المسموحة: PNG أو JPG أو WEBP');
  const value = { mime, data: file.buffer.toString('base64'), updatedAt: new Date().toISOString() };
  await setSetting('clinic.logo', value, user);
  setLogoOverride(`data:${mime};base64,${value.data}`);
  await audit({ user }, 'CLINIC_LOGO_UPDATED', 'Setting', undefined, { mime, bytes: file.buffer.length });
  return { updatedAt: value.updatedAt };
}

export async function resetLogo(user) {
  await setSetting('clinic.logo', null, user);
  setLogoOverride(null);
  await audit({ user }, 'CLINIC_LOGO_RESET', 'Setting', undefined, {});
}
