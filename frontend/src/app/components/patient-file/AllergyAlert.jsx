'use client';

export default function AllergyAlert({ allergies = [], currentMedications = [], showMedications = false }) {
  const hasAllergies = Array.isArray(allergies) && allergies.length > 0;
  const hasMeds = showMedications && Array.isArray(currentMedications) && currentMedications.length > 0;

  if (!hasAllergies && !hasMeds) return null;

  return (
    <div style={{ backgroundColor: '#f8d7da', color: '#842029', border: '1px solid #f5c2c7', borderRadius: 6, padding: '10px 14px', marginBottom: 12 }}>
      {hasAllergies && (
        <div>
          <b>تنبيه حساسية: </b>
          {allergies.map((a, i) => (
            <span key={`${a.name}-${i}`} className="badge" style={{ background: a.severity === 'SEVERE' ? '#842029' : '#dc3545', color: 'white', marginLeft: 6 }}>
              {a.name}{a.severity === 'SEVERE' ? ' (شديدة)' : ''}
            </span>
          ))}
        </div>
      )}
      {hasMeds && (
        <div style={{ marginTop: hasAllergies ? 6 : 0, fontSize: 13 }}>
          <b>أدوية مستمرة: </b>
          {currentMedications.map((m) => `${m.name}${m.dose ? ` (${m.dose})` : ''}`).join('، ')}
        </div>
      )}
    </div>
  );
}
