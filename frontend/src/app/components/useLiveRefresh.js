'use client';
import { useEffect, useRef } from 'react';
import { subscribeRealtime } from '../../lib/realtime';

export function useLiveRefresh(types, refetch, { debounceMs = 300 } = {}) {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const timerRef = useRef(null);
  const typesKey = Array.isArray(types) ? types.join(',') : '';

  useEffect(() => {
    const allowed = new Set(typesKey ? typesKey.split(',') : []);
    const unsub = subscribeRealtime((event) => {
      if (event?.type === 'poll' || allowed.has(event?.type)) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          refetchRef.current();
        }, debounceMs);
      }
    });
    return () => {
      unsub();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [typesKey, debounceMs]);
}
