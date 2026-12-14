'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getUser, logout } from '../../lib/api';
import { useEffect, useState } from 'react';
import LiveStatus from './LiveStatus';

export default function Navbar() {
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setUser(getUser()), [pathname]);
  useEffect(() => setOpen(false), [pathname]);

  if (pathname?.startsWith('/display') || pathname?.startsWith('/print')) return null;

  const navItems = [
    { href: '/', label: 'الرئيسية', roles: null },
    { href: '/admin/dashboard', label: 'الإدارة', roles: ['ADMIN'] },
    { href: '/accounting', label: 'المحاسبة', roles: ['ADMIN', 'ACCOUNTANT'] },
    { href: '/reception', label: 'الاستقبال', roles: ['RECEPTIONIST'] },
    { href: '/reception/payments', label: 'المدفوعات', roles: ['RECEPTIONIST'] },
    { href: '/reception/my-profile', label: 'ملفي', roles: ['RECEPTIONIST'] },
    { href: '/doctor', label: 'الدكتور', roles: ['DOCTOR'] },
    { href: '/doctor/patients', label: 'مرضاي', roles: ['DOCTOR'] },
    { href: '/doctor/referrals', label: 'توصية', roles: ['DOCTOR', 'LAB', 'RADIOLOGY', 'PHARMACIST'] },
    { href: '/doctor/payroll', label: 'كشوف الرواتب', roles: ['DOCTOR'] },
    ...(user?.role === 'DOCTOR' && user?.specialty?.uiProfile === 'DENTAL'
      ? [{ href: '/doctor/dental/open-treatments', label: 'العلاجات المفتوحة', roles: ['DOCTOR'] }]
      : []),
    { href: '/pharmacy', label: 'الصيدلية', roles: ['PHARMACIST'] },
    { href: '/radiology', label: 'الأشعة', roles: ['RADIOLOGY'] },
    { href: '/lab', label: 'المختبر', roles: ['LAB'] }
  ];

  const visibleItems = navItems.filter((item) => !item.roles || (user && item.roles.includes(user.role)));
  const isActive = (href) => {
    if (href === '/admin/dashboard') return pathname.startsWith('/admin');
    if (href === '/accounting') return pathname.startsWith('/accounting');
    return pathname === href;
  };

  return (
    <nav className="nav-bar">
      <div className="nav-inner">
        <button type="button" className="nav-toggle" aria-label="القائمة" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? '✕' : '☰'}
        </button>
        <div className={`nav-links${open ? ' open' : ''}`}>
          {visibleItems.map((item) => (
            <Link key={item.href} href={item.href} className={isActive(item.href) ? 'active' : ''}>
              {item.label}
            </Link>
          ))}
        </div>
        <div className="nav-user">
          {user ? (
            <>
              <LiveStatus />
              <span className="nav-name">{user.name}</span>
              <Link href="/account/password" className="nav-pass">كلمة المرور</Link>
              <button type="button" className="btn btn-danger btn-sm" onClick={logout}>خروج</button>
            </>
          ) : (
            <Link href="/login" style={{ color: 'white' }}>دخول الموظفين</Link>
          )}
        </div>
      </div>
    </nav>
  );
}
