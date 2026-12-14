export const PERMANENT_UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
export const PERMANENT_UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
export const PERMANENT_LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
export const PERMANENT_LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];

export const PRIMARY_UPPER_RIGHT = [55, 54, 53, 52, 51];
export const PRIMARY_UPPER_LEFT = [61, 62, 63, 64, 65];
export const PRIMARY_LOWER_RIGHT = [85, 84, 83, 82, 81];
export const PRIMARY_LOWER_LEFT = [71, 72, 73, 74, 75];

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

export function dentitionOfFdi(fdi) {
  const q = Math.floor(fdi / 10);
  return q >= 1 && q <= 4 ? 'PERMANENT' : 'PRIMARY';
}

export function toothLabelAr(fdi) {
  const q = Math.floor(fdi / 10);
  const pos = fdi % 10;
  const dent = q <= 4 ? 'PERMANENT' : 'PRIMARY';
  const baseName = dent === 'PERMANENT' ? PERMANENT_TOOTH_NAMES[pos] : PRIMARY_TOOTH_NAMES[pos];
  const quadName = QUADRANT_NAMES[q];
  const dentLabel = dent === 'PERMANENT' ? 'دائم' : 'لبني';
  return `السن ${fdi}: ${baseName} ${quadName} (${dentLabel})`;
}

export function toothKind(fdi) {
  const q = Math.floor(fdi / 10);
  const pos = fdi % 10;
  if (q <= 4) {
    if (pos <= 2) return 'INCISOR';
    if (pos === 3) return 'CANINE';
    if (pos <= 5) return 'PREMOLAR';
    return 'MOLAR';
  }
  if (pos <= 2) return 'INCISOR';
  if (pos === 3) return 'CANINE';
  return 'MOLAR';
}

export const STATUS_LABELS_AR = {
  HEALTHY: 'سليم',
  IN_PROGRESS: 'علاج جارٍ',
  FILLED: 'حشوة',
  CROWNED: 'تاج / كراون',
  ROOT_CANAL_DONE: 'علاج عصب',
  TREATED: 'معالج',
  SEALED: 'سيلانت',
  IMPLANT: 'زراعة',
  MISSING: 'مفقود',
};

export const STATUS_COLORS = {
  HEALTHY: '#f8f5ec',
  IN_PROGRESS: '#fb923c',
  FILLED: '#60a5fa',
  CROWNED: '#facc15',
  ROOT_CANAL_DONE: '#22c55e',
  TREATED: '#86efac',
  SEALED: '#38bdf8',
  IMPLANT: '#94a3b8',
  MISSING: 'transparent',
};

export const FINDING_LABELS = {
  CARIES: 'تسوس',
  MOBILITY: 'حركة',
  PAIN: 'ألم',
  SENSITIVITY: 'حساسية',
  FRACTURE: 'كسر',
  ABSCESS: 'خراج',
  GUM: 'التهاب لثة',
  OTHER: 'أخرى',
};
