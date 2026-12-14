'use client';

import { useEffect, useRef, useState } from 'react';
import ToothShape from './ToothShape';
import DentalLegend from './DentalLegend';
import {
  PRIMARY_LOWER_LEFT,
  PRIMARY_LOWER_RIGHT,
  PRIMARY_UPPER_LEFT,
  PRIMARY_UPPER_RIGHT,
  PERMANENT_LOWER_LEFT,
  PERMANENT_LOWER_RIGHT,
  PERMANENT_UPPER_LEFT,
  PERMANENT_UPPER_RIGHT,
} from './teethData';

const COMPACT_BELOW = 480; // عرض الحاوية (px) الذي تتحول عنده اللوحة لعرض الموبايل

const QUADRANT_TITLES = {
  UR: 'العلوي الأيمن', UL: 'العلوي الأيسر', LR: 'السفلي الأيمن', LL: 'السفلي الأيسر',
};

export default function DentalChart({
  mode = 'PERMANENT',
  onModeChange,
  teethStates = {},
  selectedFdi = null,
  todayFdis = [],
  plannedFdis = [],
  onSelect,
  readOnly = false,
  printMode = false,
}) {
  const todaySet = new Set(todayFdis.map(Number));
  const plannedSet = new Set(plannedFdis.map(Number));
  const primary = mode === 'PRIMARY';

  // الحاوية الضيقة (موبايل): الأسنان في 4 صفوف (ربع فك لكل صف) بحجم مريح للّمس
  const wrapRef = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || printMode || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => setCompact(el.clientWidth < COMPACT_BELOW);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [printMode]);

  // ---- هندسة الرسم ----
  const step = 38;
  const centerGap = 22;
  const leftStartX = 16;
  const midlineX = leftStartX + 8 * step + centerGap / 2;
  const rightStartX = midlineX + centerGap / 2;
  const wideWidth = rightStartX + 8 * step + 16;
  const primStep = 34;
  const primLeftStartX = midlineX - centerGap / 2 - 5 * primStep;
  const primRightStartX = midlineX + centerGap / 2;

  const sets = primary
    ? { UR: PRIMARY_UPPER_RIGHT, UL: PRIMARY_UPPER_LEFT, LR: PRIMARY_LOWER_RIGHT, LL: PRIMARY_LOWER_LEFT }
    : { UR: PERMANENT_UPPER_RIGHT, UL: PERMANENT_UPPER_LEFT, LR: PERMANENT_LOWER_RIGHT, LL: PERMANENT_LOWER_LEFT };
  const scale = primary ? 0.88 : 1;
  const tStep = primary ? primStep : step;

  let teeth; let svgWidth; let svgHeight; let labels = [];
  if (!compact) {
    svgWidth = wideWidth;
    svgHeight = 195;
    const upY = primary ? 28 : 24;
    const leftX = primary ? primLeftStartX : leftStartX;
    const rightX = primary ? primRightStartX : rightStartX;
    teeth = [
      ...sets.UR.map((fdi, i) => ({ fdi, x: leftX + i * tStep, y: upY, isUpper: true })),
      ...sets.UL.map((fdi, i) => ({ fdi, x: rightX + i * tStep, y: upY, isUpper: true })),
      ...sets.LR.map((fdi, i) => ({ fdi, x: leftX + i * tStep, y: 114, isUpper: false })),
      ...sets.LL.map((fdi, i) => ({ fdi, x: rightX + i * tStep, y: 114, isUpper: false })),
    ];
    labels = [
      { x: 20, y: 16, text: 'أيمن المريض', anchor: 'start' },
      { x: svgWidth - 20, y: 16, text: 'أيسر المريض', anchor: 'end' },
    ];
  } else {
    svgWidth = 8 * step + 32;
    const rowH = 126;
    const rows = ['UR', 'UL', 'LR', 'LL'];
    const rowX = (n) => (svgWidth - n * tStep) / 2;
    svgHeight = rows.length * rowH + 8;
    teeth = rows.flatMap((key, r) => sets[key].map((fdi, i) => ({
      fdi, x: rowX(sets[key].length) + i * tStep, y: r * rowH + (key[0] === 'U' ? 30 : 50), isUpper: key[0] === 'U',
    })));
    labels = rows.map((key, r) => ({ x: svgWidth / 2, y: r * rowH + 14, text: `${QUADRANT_TITLES[key]} (${sets[key][0]}–${sets[key][sets[key].length - 1]})`, anchor: 'middle' }));
  }

  return (
    <div ref={wrapRef} style={{ width: '100%' }}>
      {onModeChange && (
        <div dir="rtl" style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>نوع الأسنان:</span>
          {[
            { id: 'PERMANENT', label: 'دائمة (32)' },
            { id: 'PRIMARY', label: 'لبنية (20)' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onModeChange(opt.id)}
              className={`btn ${mode === opt.id ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '6px 14px', fontSize: 13 }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      <div dir="ltr" style={{ width: '100%', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: compact ? 6 : 10 }}>
        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {labels.map((l) => (
            <text key={l.text} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={12} fontWeight={700} fill="#475569">{l.text}</text>
          ))}
          {!compact && (
            <line x1={midlineX} y1={22} x2={midlineX} y2={svgHeight - 10} stroke="#cbd5e1" strokeWidth={2} strokeDasharray="4,4" />
          )}
          {teeth.map((t) => (
            <ToothShape
              key={t.fdi}
              fdi={t.fdi}
              x={t.x}
              y={t.y}
              isUpper={t.isUpper}
              scale={scale}
              state={teethStates[t.fdi]}
              selected={selectedFdi === t.fdi}
              isToday={todaySet.has(t.fdi)}
              isPlanned={plannedSet.has(t.fdi)}
              onSelect={onSelect}
              readOnly={readOnly}
              printMode={printMode}
            />
          ))}
        </svg>
      </div>

      <DentalLegend />
    </div>
  );
}
