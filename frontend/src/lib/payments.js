// Payment constants shared by every screen (mirrors backend/config/paymentMethods.js).
export const WALLET_PROVIDERS = [
  { key: 'ONE_CASH', label: 'ون كاش (One Cash)' },
  { key: 'FLOOSAK', label: 'فلوسك (Floosak)' },
  { key: 'JAWALI', label: 'جوالي (Jawali)' },
  { key: 'CASH_WALLET', label: 'كاش (Cash)' },
  { key: 'MAHFATHATI', label: 'محفظتي (Mahfathati)' },
  { key: 'M_FLOOS', label: 'إم فلوس (M-Floos)' },
  { key: 'SHAMIL_MONEY', label: 'شامل موني (Shamil Money)' },
  { key: 'YEMEN_WALLET', label: 'يمن والت (Yemen Wallet)' },
  { key: 'JAIB', label: 'جيب (Jaib)' }
];

export function walletLabel(key) {
  return WALLET_PROVIDERS.find((w) => w.key === key)?.label || 'محفظة أخرى';
}

export function methodLabel(method, provider) {
  if (method === 'CASH') return 'نقدي';
  if (method === 'WALLET') return provider ? walletLabel(provider) : 'محفظة إلكترونية';
  return method || '—';
}

export function money(value) {
  const n = Number(value || 0);
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
