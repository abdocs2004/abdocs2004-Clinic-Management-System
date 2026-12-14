// هوية النظام: مركز تراست الطبي
export const BRAND = {
  nameAr: 'مركز تراست الطبي',
  nameEn: 'Trust Medical Center',
  name: 'مركز تراست الطبي | Trust Medical Center',
  address: 'الجمهورية اليمنية - محافظة صنعاء',
  // الشعار يُخدم من الخادم (قابل للتغيير من بيانات العيادة في لوحة المدير)
  logo: `${process.env.NEXT_PUBLIC_API_URL || '/api/v1'}/clinic/logo`,
};
