'use client';

const SURFACES = [
  { code: 'M', label: 'إنسي M' },
  { code: 'D', label: 'وحشي D' },
  { code: 'O', label: 'إطباقي O' },
  { code: 'I', label: 'قاطع I' },
  { code: 'B', label: 'دهليزي B' },
  { code: 'F', label: 'شفوي F' },
  { code: 'L', label: 'لساني L' },
  { code: 'P', label: 'حنكي P' },
];

export default function SurfacesPicker({ value = [], onChange }) {
  const toggle = (code) => {
    if (value.includes(code)) {
      onChange(value.filter((c) => c !== code));
    } else if (value.length < 5) {
      onChange([...value, code]);
    }
  };

  return (
    <div>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
        الأسطح (اختياري، حتى 5)
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {SURFACES.map((s) => (
          <button
            key={s.code}
            type="button"
            onClick={() => toggle(s.code)}
            className={`btn ${value.includes(s.code) ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '3px 8px', fontSize: 11 }}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
