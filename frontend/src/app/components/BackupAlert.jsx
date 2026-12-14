'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

export default function BackupAlert() {
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api('/admin/backups/status');
        if (!active) return;
        const alerts = res?.alerts || res?.data?.alerts || [];
        if (alerts.length === 0) {
          setAlert(null);
          return;
        }
        const severe = alerts.find((a) => a.level === 'error') || alerts[0];
        setAlert(severe);
      } catch {
        // Silent fail on alert banner
      }
    }
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (!alert) return null;

  const isError = alert.level === 'error';
  return (
    <div
      dir="rtl"
      className={`alert ${isError ? 'alert-error' : 'alert-warning'}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 16,
        background: isError ? '#fef2f2' : '#fffbeb',
        border: `1px solid ${isError ? '#fca5a5' : '#fcd34d'}`,
        color: isError ? '#991b1b' : '#92400e',
        borderRadius: 8,
        padding: '10px 16px',
      }}
    >
      <span>
        <strong>{isError ? 'تنبيه نسخ احتياطي:' : 'تحذير نسخ احتياطي:'}</strong> {alert.message}
      </span>
      <Link
        href="/admin/backups"
        className="btn"
        style={{
          textDecoration: 'none',
          background: isError ? '#dc2626' : '#d97706',
          color: '#fff',
          padding: '6px 12px',
          borderRadius: 6,
          fontSize: 13,
          whiteSpace: 'nowrap',
        }}
      >
        إدارة النسخ
      </Link>
    </div>
  );
}
