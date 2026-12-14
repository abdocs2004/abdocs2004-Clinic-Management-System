'use client';
import { useEffect } from 'react';
import { requireRole } from '@/lib/api';
import MyDrawerBar from '../components/billing/MyDrawerBar';
import PaymentsView from '../../components/PaymentsView';

export default function ReceptionPaymentsPage() {
  useEffect(() => { requireRole('RECEPTIONIST'); }, []);
  return (
    <div className="container">
      <MyDrawerBar />
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>المدفوعات</h1>
      <PaymentsView restricted />
    </div>
  );
}
