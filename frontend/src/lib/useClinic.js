'use client';
import { useEffect, useState } from 'react';
import { BRAND } from './brand';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

/** بيانات المركز العامة (الاسم/العنوان/الهاتف) من الإعدادات، مع الافتراضي إلى هوية تراست. */
export function useClinic() {
  const [clinic, setClinic] = useState({ name: BRAND.name, address: BRAND.address, phone: '' });
  useEffect(() => {
    fetch(`${API_URL}/clinic/public`).then((r) => r.json()).then((j) => { if (j?.data?.name) setClinic(j.data); }).catch(() => {});
  }, []);
  return clinic;
}
