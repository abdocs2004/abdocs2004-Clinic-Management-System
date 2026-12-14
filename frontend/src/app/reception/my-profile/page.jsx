'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { requireRole } from '@/lib/api';
import EmployeeProfileView from '../../components/EmployeeProfileView';

export default function MyProfilePage() {
  useEffect(() => { requireRole('RECEPTIONIST'); }, []);
  return (
    <div className="container">
      <Link href="/reception" style={{ fontSize: 13 }}>← لوحة الاستقبال</Link>
      <h1 style={{ fontSize: 22, margin: '8px 0 12px' }}>ملفي وإجمالي تعاملاتي</h1>
      <EmployeeProfileView path="/reports/employees/me" />
    </div>
  );
}
