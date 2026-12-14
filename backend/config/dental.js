export const PERMANENT_QUADRANTS = [1, 2, 3, 4];
export const PRIMARY_QUADRANTS = [5, 6, 7, 8];

export const PERMANENT_FDI = [
  18, 17, 16, 15, 14, 13, 12, 11,
  21, 22, 23, 24, 25, 26, 27, 28,
  48, 47, 46, 45, 44, 43, 42, 41,
  31, 32, 33, 34, 35, 36, 37, 38,
];

export const PRIMARY_FDI = [
  55, 54, 53, 52, 51,
  61, 62, 63, 64, 65,
  85, 84, 83, 82, 81,
  71, 72, 73, 74, 75,
];

export const ALL_VALID_FDI = new Set([...PERMANENT_FDI, ...PRIMARY_FDI]);

export function isValidFdi(fdi) {
  return Number.isInteger(fdi) && ALL_VALID_FDI.has(fdi);
}

export function dentitionOfFdi(fdi) {
  if (!isValidFdi(fdi)) return null;
  const q = Math.floor(fdi / 10);
  return q >= 1 && q <= 4 ? 'PERMANENT' : 'PRIMARY';
}

export function quadrantOf(fdi) {
  if (!isValidFdi(fdi)) return null;
  return Math.floor(fdi / 10);
}

const PERMANENT_TOOTH_NAMES = {
  1: 'قاطع مركزي',
  2: 'قاطع جانبي',
  3: 'ناب',
  4: 'ضاحك أول',
  5: 'ضاحك ثانٍ',
  6: 'رحى أولى',
  7: 'رحى ثانية',
  8: 'رحى ثالثة (ضرس العقل)',
};

const PRIMARY_TOOTH_NAMES = {
  1: 'قاطع مركزي',
  2: 'قاطع جانبي',
  3: 'ناب',
  4: 'رحى أولى لبنية',
  5: 'رحى ثانية لبنية',
};

const QUADRANT_NAMES = {
  1: 'علوي أيمن',
  2: 'علوي أيسر',
  3: 'سفلي أيسر',
  4: 'سفلي أيمن',
  5: 'علوي أيمن',
  6: 'علوي أيسر',
  7: 'سفلي أيسر',
  8: 'سفلي أيمن',
};

export function toothLabelAr(fdi) {
  if (!isValidFdi(fdi)) return `سن غير صالح (${fdi})`;
  const q = Math.floor(fdi / 10);
  const pos = fdi % 10;
  const dent = q <= 4 ? 'PERMANENT' : 'PRIMARY';
  const baseName = dent === 'PERMANENT' ? PERMANENT_TOOTH_NAMES[pos] : PRIMARY_TOOTH_NAMES[pos];
  const quadName = QUADRANT_NAMES[q];
  const dentLabel = dent === 'PERMANENT' ? 'دائم' : 'لبني';
  return `السن ${fdi}: ${baseName} ${quadName} (${dentLabel})`;
}

export const DENTAL_FINDINGS = [
  'CARIES',
  'MOBILITY',
  'PAIN',
  'SENSITIVITY',
  'FRACTURE',
  'ABSCESS',
  'GUM',
  'OTHER',
];

export const DENTAL_RESULT_STATUSES = [
  'MISSING',
  'FILLED',
  'CROWNED',
  'ROOT_CANAL_DONE',
  'TREATED',
  'SEALED',
  'IMPLANT',
  'NONE',
];

export const DENTAL_SCOPES = ['TOOTH', 'MOUTH'];
export const DENTAL_SURFACES = ['M', 'D', 'O', 'I', 'B', 'F', 'L', 'P'];
