'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import BackupAlert from '../../components/BackupAlert';

const LINKS = [
  { href: '/admin/dashboard', label: 'نظرة عامة' },
  { href: '/admin/doctors', label: 'إدارة الأطباء' },
  { href: '/admin/rooms', label: 'الغرف' },
  { href: '/admin/specialties', label: 'إدارة التخصصات' },
  { href: '/admin/dental-procedures', label: 'إجراءات الأسنان' },
  { href: '/admin/clinic', label: 'بيانات العيادة' },
  { href: '/admin/medical-services', label: 'الخدمات الطبية' },
  { href: '/accounting', label: 'المحاسبة' },
  { href: '/accounting/employees', label: 'ملفات موظفي الاستقبال' },
  { href: '/admin/users', label: 'إدارة المستخدمين' },
  { href: '/admin/patients', label: 'المرضى' },
  { href: '/admin/analytics', label: 'التحليلات' },
  { href: '/admin/display', label: 'شاشة العرض' },
  { href: '/admin/backups', label: 'النسخ الاحتياطي' },
  { href: '/admin/audit', label: 'سجل التدقيق' }
];

export default function AdminNav() {
  const pathname = usePathname();
  return (
    <>
      <BackupAlert />
      <div className="tabs" style={{ marginBottom: 20, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} className={`tab ${pathname === link.href ? 'active' : ''}`} style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}>
            {link.label}
          </Link>
        ))}
      </div>
    </>
  );
}
