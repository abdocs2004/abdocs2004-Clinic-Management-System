const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;

export function toLatinDigits(value = '') {
  return String(value).replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (char) => {
    const code = char.charCodeAt(0);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      return String(code - ARABIC_INDIC_ZERO);
    }
    return String(code - EXTENDED_ARABIC_INDIC_ZERO);
  });
}

export function normalizePhone(raw, defaultCountryCode = process.env.DEFAULT_COUNTRY_CODE || '20') {
  if (raw === null || raw === undefined) return null;
  let cleaned = toLatinDigits(String(raw)).trim();
  cleaned = cleaned.replace(/[\s\-().]/g, '');
  if (!cleaned) return null;

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    if (digits.length < 7) return null;
    return `+${digits}`;
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 7) return null;

  const country = String(defaultCountryCode || '20').replace(/\D/g, '');
  if (digitsOnly.startsWith('0')) {
    return `+${country}${digitsOnly.slice(1)}`;
  }

  return `+${country}${digitsOnly}`;
}
