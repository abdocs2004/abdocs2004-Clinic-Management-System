// طرق الدفع المعتمدة في العيادة: نقدي أو محفظة إلكترونية (محافظ اليمن).
export const PAYMENT_METHODS = ['CASH', 'WALLET'];

export const PAYMENT_METHOD_LABELS = { CASH: 'نقدي', WALLET: 'محفظة إلكترونية' };

export const WALLET_PROVIDERS = [
  { key: 'ONE_CASH', label: 'ون كاش (One Cash)' },
  { key: 'FLOOSAK', label: 'فلوسك (Floosak)' },
  { key: 'JAWALI', label: 'جوالي (Jawali)' },
  { key: 'CASH_WALLET', label: 'كاش (Cash)' },
  { key: 'MAHFATHATI', label: 'محفظتي (Mahfathati)' },
  { key: 'M_FLOOS', label: 'إم-فلوس (M-Floos)' },
  { key: 'SHAMIL_MONEY', label: 'شامل موني (Shamil Money)' },
  { key: 'YEMEN_WALLET', label: 'يمن والت (Yemen Wallet)' },
  { key: 'JAIB', label: 'جيب (Jaib)' },
];

export const WALLET_PROVIDER_KEYS = WALLET_PROVIDERS.map((w) => w.key);

export function walletLabel(key) {
  return WALLET_PROVIDERS.find((w) => w.key === key)?.label || 'محفظة أخرى';
}

export function methodLabel(method, provider) {
  if (method === 'WALLET') return provider ? walletLabel(provider) : PAYMENT_METHOD_LABELS.WALLET;
  return PAYMENT_METHOD_LABELS[method] || method;
}
