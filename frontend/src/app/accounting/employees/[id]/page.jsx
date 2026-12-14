'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import AccountingNav from '../../components/AccountingNav';
import EmployeeProfileView from '../../../components/EmployeeProfileView';
import { requireRole } from '@/lib/api';

export default function EmployeeProfilePage() {
  const { id } = useParams();
  useEffect(() => { requireRole('ACCOUNTANT', 'ADMIN'); }, []);
  return (
    <div className="container">
      <AccountingNav />
      <Link href="/accounting/employees" style={{ fontSize: 13 }}>← كل الموظفين</Link>
      <h1 style={{ fontSize: 22, margin: '8px 0 12px' }}>ملف موظف الاستقبال</h1>
      <EmployeeProfileView path={`/reports/employees/${id}`} />
    </div>
  );
}
