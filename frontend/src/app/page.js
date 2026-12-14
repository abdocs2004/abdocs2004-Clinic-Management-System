'use client';
import Link from 'next/link';
import { useClinic } from '../lib/useClinic';
import { BRAND } from '../lib/brand';

export default function HomePage() {
  const clinic = useClinic();
  return (
    <div className="container">
      <div className="card" style={{ maxWidth: '600px', margin: '60px auto', textAlign: 'center' }}>
        <img src={BRAND.logo} alt={clinic.name} style={{ maxWidth: 220, height: 'auto', margin: '0 auto 8px', display: 'block' }} />
        <h1 style={{ color: '#2c3e50', marginBottom: '16px' }}>{clinic.name}</h1>
        <p style={{ color: '#666', marginBottom: '24px' }}>يتم إنشاء رقم المريض وتسجيل الزيارة من خلال موظفي الاستقبال.</p>
        <Link href="/login" className="btn btn-primary">دخول الموظفين</Link>
      </div>
    </div>
  );
}