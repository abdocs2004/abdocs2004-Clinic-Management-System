'use client';

import { STATUS_COLORS, STATUS_LABELS_AR } from './teethData';

const LEGEND_ORDER = [
  'HEALTHY',
  'IN_PROGRESS',
  'FILLED',
  'CROWNED',
  'ROOT_CANAL_DONE',
  'TREATED',
  'SEALED',
  'IMPLANT',
  'MISSING',
];

export default function DentalLegend() {
  return (
    <div dir="rtl" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10, fontSize: 12, color: '#334155' }}>
      {LEGEND_ORDER.map((st) => (
        <div key={st} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: 3,
              display: 'inline-block',
              background: STATUS_COLORS[st],
              border: st === 'MISSING' ? '1.5px dashed #64748b' : '1px solid #475569',
            }}
          />
          <span>{STATUS_LABELS_AR[st]}</span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#dc2626', display: 'inline-block' }} />
        <span>شكوى مفتوحة</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#2563eb', display: 'inline-block' }} />
        <span>مسجّل اليوم</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 14, height: 14, borderRadius: 3, border: '1.5px dashed #2563eb', display: 'inline-block' }} />
        <span>مخطط</span>
      </div>
    </div>
  );
}
