'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getUser } from '../../../lib/api';
import AdminNav from '../../admin/components/AdminNav';

const LINKS = [
  { href: '/accounting', label: 'لوحة المحاسبة' },
  { href: '/accounting/payments', label: 'المدفوعات' },
  { href: '/accounting/invoices', label: 'الفواتير' },
  { href: '/accounting/employees', label: 'موظفو الاستقبال' },
  { href: '/accounting/shifts', label: 'أدراج الموظفين' },
  { href: '/accounting/closing', label: 'الإقفال اليومي' },
  { href: '/accounting/reports', label: 'التقارير' },
  { href: '/accounting/services', label: 'كتالوج الخدمات' },
  { href: '/accounting/payroll', label: 'رواتب الأطباء' },
  { href: '/accounting/payroll-profiles', label: 'راتب ونسبة الطبيب' },
  { href: '/accounting/settings', label: 'إعدادات الفوترة' },
];

export default function AccountingNav() {
  const pathname = usePathname();
  const [role, setRole] = useState(null);
  useEffect(() => {
    setRole(getUser()?.role || null);
  }, []);

  return (
    <>
    {role === 'ADMIN' && <AdminNav />}
    <div className="tabs" style={{ marginBottom: 18, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`tab ${pathname === l.href ? 'active' : ''}`}
          style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          {l.label}
        </Link>
      ))}
    </div>
    </>
  );
}
