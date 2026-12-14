'use client';
import { useState, useEffect } from 'react';
import { subscribeRealtimeStatus } from '../../lib/realtime';

const STATUS_MAP = {
  connected: { color: '#28a745', text: 'متصل' },
  reconnecting: { color: '#ffc107', text: 'إعادة اتصال' },
  polling: { color: '#fd7e14', text: 'تحديث دوري' },
  disconnected: { color: '#6c757d', text: 'غير متصل' }
};

export default function LiveStatus() {
  const [status, setStatus] = useState('disconnected');
  useEffect(() => subscribeRealtimeStatus(setStatus), []);
  const info = STATUS_MAP[status] || STATUS_MAP.disconnected;

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#ecf0f1' }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: info.color, display: 'inline-block' }} />
      <span>{info.text}</span>
    </span>
  );
}
