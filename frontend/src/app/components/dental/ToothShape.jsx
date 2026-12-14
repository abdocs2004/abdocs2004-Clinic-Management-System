'use client';

import { STATUS_COLORS, STATUS_LABELS_AR, toothKind, toothLabelAr } from './teethData';

export default function ToothShape({
  fdi,
  x,
  y,
  isUpper,
  scale = 1,
  state = {},
  selected = false,
  isToday = false,
  isPlanned = false,
  onSelect,
  readOnly = false,
  printMode = false,
}) {
  const status = state.status || 'HEALTHY';
  const fill = STATUS_COLORS[status] || STATUS_COLORS.HEALTHY;
  const kind = toothKind(fdi);
  const label = `${toothLabelAr(fdi)} — ${STATUS_LABELS_AR[status] || status}`;

  const w = 32 * scale;
  const h = 54 * scale;

  // Root paths (pointing up for upper jaw, down for lower jaw)
  const rootPaths = (() => {
    if (isUpper) {
      if (kind === 'MOLAR') {
        return ['M 6,24 L 4,4 Q 7,0 11,6 L 13,24', 'M 19,24 L 21,6 Q 25,0 28,4 L 26,24'];
      }
      if (kind === 'PREMOLAR') {
        return ['M 8,24 L 9,5 Q 13,1 16,6 L 16,24', 'M 17,24 L 18,6 Q 21,1 24,5 L 23,24'];
      }
      return ['M 10,24 L 14,4 Q 16,0 18,4 L 22,24'];
    } else {
      if (kind === 'MOLAR') {
        return ['M 6,30 L 4,50 Q 7,54 11,48 L 13,30', 'M 19,30 L 21,48 Q 25,54 28,50 L 26,30'];
      }
      if (kind === 'PREMOLAR') {
        return ['M 8,30 L 9,49 Q 13,53 16,48 L 16,30', 'M 17,30 L 18,48 Q 21,53 24,49 L 23,30'];
      }
      return ['M 10,30 L 14,50 Q 16,54 18,50 L 22,30'];
    }
  })();

  const crownY = isUpper ? 22 : 6;
  const crownH = 26;
  const strokeColor = selected ? '#1d4ed8' : isPlanned ? '#2563eb' : status === 'MISSING' ? '#64748b' : '#334155';
  const strokeWidth = selected ? 2.6 : isPlanned ? 2 : 1.4;
  const dashArray = status === 'MISSING' || isPlanned ? '3,3' : undefined;

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.(fdi);
    }
  };

  return (
    <g
      transform={`translate(${x}, ${y})`}
      role={printMode ? undefined : 'button'}
      tabIndex={printMode ? undefined : 0}
      aria-label={label}
      data-fdi={fdi}
      data-status={status}
      data-planned={isPlanned ? 'true' : undefined}
      onClick={printMode ? undefined : () => onSelect?.(fdi)}
      onKeyDown={printMode ? undefined : handleKeyDown}
      style={{ cursor: printMode ? 'default' : 'pointer', outline: 'none' }}
    >
      <title>{label}</title>
      {/* Hit area */}
      <rect x={-2} y={-2} width={w + 4} height={h + 18} fill="transparent" />

      <g transform={`scale(${scale})`}>
        {rootPaths.map((d, i) => (
          <path
            key={i}
            d={d}
            fill={fill}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
        ))}
        <rect
          x={4}
          y={crownY}
          width={24}
          height={crownH}
          rx={kind === 'MOLAR' ? 5 : 7}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={dashArray}
        />

        {status === 'IMPLANT' && (
          <g stroke="#334155" strokeWidth="1.2">
            <line x1="11" y1={isUpper ? 8 : 34} x2="21" y2={isUpper ? 8 : 34} />
            <line x1="11" y1={isUpper ? 13 : 39} x2="21" y2={isUpper ? 13 : 39} />
            <line x1="11" y1={isUpper ? 18 : 44} x2="21" y2={isUpper ? 18 : 44} />
          </g>
        )}

        {status === 'MISSING' && (
          <g stroke="#64748b" strokeWidth="2">
            <line x1="9" y1={crownY + 5} x2="23" y2={crownY + crownH - 5} />
            <line x1="23" y1={crownY + 5} x2="9" y2={crownY + crownH - 5} />
          </g>
        )}

        {state.hasComplaint && (
          <circle cx="26" cy={crownY + 4} r="4" fill="#dc2626" stroke="#fff" strokeWidth="1" />
        )}

        {isToday && (
          <circle cx="6" cy={crownY + 4} r="3.5" fill="#2563eb" stroke="#fff" strokeWidth="1" />
        )}
      </g>

      <text
        x={w / 2}
        y={isUpper ? h + 11 : -4}
        textAnchor="middle"
        fontSize={11}
        fontWeight={selected ? 700 : 600}
        fill={selected ? '#1d4ed8' : '#1e293b'}
      >
        {fdi}
      </text>
    </g>
  );
}
