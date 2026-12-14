'use client';
import { useEffect } from 'react';
import { requireRole } from '@/lib/api';
import AccountingNav from '../components/AccountingNav';
import PaymentsView from '../../components/PaymentsView';

export default function AccountingPaymentsPage() {
  useEffect(() => { requireRole('ACCOUNTANT', 'ADMIN'); }, []);
  return (
    <div className="container">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>مدفوعات المرضى</h1>
      <PaymentsView />
    </div>
  );
}
