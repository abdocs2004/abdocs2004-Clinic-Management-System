'use client';
import { useState, useEffect, useRef } from 'react';
import { saveConsultationDraft } from '../../../lib/api';

export function useConsultationDraft(visitId, enabled, formState) {
  const [statusLabel, setStatusLabel] = useState('');
  const timerRef = useRef(null);
  const firstRunRef = useRef(true);

  useEffect(() => {
    firstRunRef.current = true;
    setStatusLabel('');
    if (timerRef.current) clearTimeout(timerRef.current);
  }, [visitId]);

  useEffect(() => {
    if (!enabled || !visitId) return;
    if (firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setStatusLabel('جارٍ الحفظ...');
      try {
        await saveConsultationDraft(visitId, formState);
        setStatusLabel('تم الحفظ تلقائيًا');
      } catch {
        setStatusLabel('تعذّر الحفظ');
      }
    }, 2500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visitId, enabled, formState]);

  return { statusLabel, clearStatus: () => setStatusLabel('') };
}
