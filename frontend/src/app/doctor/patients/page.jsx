'use client';
import { useState, useEffect, useCallback } from 'react';
import { apiPaginated, requireRole } from '../../../lib/api';
import PatientFile from '../../components/patient-file/PatientFile';

export default function DoctorPatientsPage() {
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback((search = q) => {
    apiPaginated(`/patients?q=${encodeURIComponent(search)}&page=1&limit=30`)
      .then(({ data }) => setPatients(data))
      .catch((e) => setError(e.message));
  }, [q]);

  useEffect(() => { if (requireRole('DOCTOR')) load(''); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>مرضاي</h1>
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 20 }}>
        <div className="card">
          <input type="text" placeholder="بحث بالاسم أو الرقم الطبي أو الهاتف" value={q}
            onChange={(e) => { setQ(e.target.value); load(e.target.value); }} style={{ marginBottom: 12 }} />
          <div style={{ maxHeight: 560, overflowY: 'auto' }}>
            {patients.length === 0 ? <p style={{ textAlign: 'center', color: '#666' }}>لا يوجد مرضى</p> : patients.map((p) => (
              <div key={p.id} className="card" style={{ margin: '8px 0', cursor: 'pointer', background: selectedId === p.id ? '#f8f9fa' : 'white' }}
                onClick={() => setSelectedId(p.id)}>
                <b>{p.fullName}</b>
                <div style={{ fontSize: 13, color: '#666' }}>{p.serialNumber} | {p.phone}</div>
              </div>
            ))}
          </div>
        </div>
        <div>
          {selectedId ? <PatientFile patientId={selectedId} /> : (
            <div className="card" style={{ textAlign: 'center', color: '#666', padding: 40 }}>اختر مريضًا لعرض ملفه الطبي</div>
          )}
        </div>
      </div>
    </div>
  );
}
