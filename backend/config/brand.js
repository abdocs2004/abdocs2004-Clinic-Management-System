// هوية النظام: مركز تراست الطبي
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRAND = {
  nameAr: 'مركز تراست الطبي',
  nameEn: 'Trust Medical Center',
  name: 'مركز تراست الطبي | Trust Medical Center',
  address: 'الجمهورية اليمنية - محافظة صنعاء',
};
const LOGO_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/logo.jpg');

let logoUri = null;
let override = null; // شعار مرفوع من الأدمن (data URI) يتغلب على الافتراضي
export function setLogoOverride(uri) { override = uri || null; }
export function getLogoDataUri() {
  if (override) return override;
  if (logoUri === null) {
    try { logoUri = `data:image/jpeg;base64,${fs.readFileSync(LOGO_PATH).toString('base64')}`; } catch { logoUri = ''; }
  }
  return logoUri;
}
