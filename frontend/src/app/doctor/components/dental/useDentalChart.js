'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function useDentalChart(patientId, visitId) {
  const [chart, setChart] = useState({ dentitionMode: 'PERMANENT', teeth: {}, hasData: false });
  const [procedures, setProcedures] = useState([]);
  const [visitEntries, setVisitEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!patientId || !visitId) return;
    setError('');
    try {
      const [ch, procs, entries] = await Promise.all([
        api(`/patients/${patientId}/dental/chart`),
        api('/dental-procedures'),
        api(`/visits/${visitId}/dental-entries`),
      ]);
      setChart(ch || { dentitionMode: 'PERMANENT', teeth: {}, hasData: false });
      setProcedures(Array.isArray(procs) ? procs : []);
      setVisitEntries(Array.isArray(entries) ? entries : []);
    } catch (e) {
      setError(e.message || 'تعذر تحميل مخطط الأسنان');
    } finally {
      setLoading(false);
    }
  }, [patientId, visitId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const changeMode = async (mode) => {
    setError('');
    try {
      await api(`/patients/${patientId}/dental/dentition`, {
        method: 'PUT',
        body: JSON.stringify({ mode }),
      });
      setChart((prev) => ({ ...prev, dentitionMode: mode }));
    } catch (e) {
      setError(e.message);
    }
  };

  return { chart, procedures, visitEntries, loading, error, refresh, changeMode };
}
