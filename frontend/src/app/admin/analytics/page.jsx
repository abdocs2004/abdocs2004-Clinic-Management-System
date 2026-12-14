'use client';
import { useState, useEffect, useCallback } from 'react';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

const COLORS = ['#007bff', '#28a745', '#ffc107', '#dc3545', '#17a2b8', '#6f42c1', '#fd7e14', '#20c997'];
const RANGES = [{ value: 'today', label: 'اليوم' }, { value: '7d', label: 'آخر 7 أيام' }, { value: 'month', label: 'هذا الشهر' }];

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [visits, setVisits] = useState(null);
  const [doctors, setDoctors] = useState(null);
  const [specialties, setSpecialties] = useState(null);
  const [radiology, setRadiology] = useState(null);
  const [pharmacy, setPharmacy] = useState(null);
  const [error, setError] = useState('');

  const queryString = useCallback(() => {
    if (customFrom && customTo) return `from=${customFrom}&to=${customTo}`;
    return `range=${range}`;
  }, [range, customFrom, customTo]);

  const load = useCallback(() => {
    const qs = queryString();
    Promise.all([
      api(`/admin/analytics/visits?${qs}`),
      api(`/admin/analytics/doctors?${qs}`),
      api(`/admin/analytics/specialties?${qs}`),
      api(`/admin/analytics/radiology?${qs}`),
      api(`/admin/analytics/pharmacy?${qs}`)
    ]).then(([v, d, s, r, p]) => { setVisits(v); setDoctors(d); setSpecialties(s); setRadiology(r); setPharmacy(p); })
      .catch((exception) => setError(exception.message));
  }, [queryString]);

  useEffect(() => { if (requireRole('ADMIN')) load(); }, [load]);

  const statusPieData = visits ? Object.entries(visits.byStatus).map(([status, count]) => ({ name: status, value: count })) : [];

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>تحليلات المركز الطبي</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {RANGES.map((r) => (
            <button key={r.value} className={`btn btn-sm ${range === r.value && !customFrom ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setRange(r.value); setCustomFrom(''); setCustomTo(''); }}>{r.label}</button>
          ))}
          <span style={{ color: '#888' }}>أو نطاق مخصص:</span>
          <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
          <span>إلى</span>
          <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
          <button className="btn btn-primary btn-sm" onClick={load}>تطبيق</button>
        </div>
      </div>

      {visits && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2>الزيارات حسب اليوم ({visits.totalVisits} زيارة)</h2>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={visits.perDay}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke="#007bff" strokeWidth={2} name="عدد الزيارات" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
        {visits && (
          <div className="card">
            <h2>الزيارات حسب التخصص</h2>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={visits.bySpecialty}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="specialty" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#28a745" name="زيارات" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {visits && (
          <div className="card">
            <h2>توزيع حالات الزيارة</h2>
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={statusPieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                  {statusPieData.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip /><Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {doctors && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2>حمل العمل حسب الطبيب ({doctors.activeDoctors}/{doctors.totalDoctors} نشط)</h2>
          <ResponsiveContainer width="100%" height={Math.max(200, doctors.doctors.length * 45)}>
            <BarChart data={doctors.doctors} layout="vertical" margin={{ left: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="visitsInRange" fill="#007bff" name="زيارات في الفترة" />
              <Bar dataKey="completedInRange" fill="#28a745" name="مكتملة" />
              <Bar dataKey="waiting" fill="#ffc107" name="في الانتظار الآن" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {specialties && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2>ملخص التخصصات</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #ddd', textAlign: 'right' }}>
                <th style={{ padding: 8 }}>التخصص</th><th>الطبيب</th><th>المرضى</th><th>الزيارات</th><th>اليوم</th><th>الانتظار</th><th>مكتملة</th><th>عاجلة</th><th>طلبات أشعة</th>
              </tr>
            </thead>
            <tbody>
              {specialties.specialties.map((s) => (
                <tr key={s.id} style={{ borderBottom: '1px solid #eee', textAlign: 'right' }}>
                  <td style={{ padding: 8 }}>{s.name}</td>
                  <td>{s.assignedDoctor || '—'}</td>
                  <td>{s.totalPatients}</td>
                  <td>{s.totalVisits}</td>
                  <td>{s.todaysVisits}</td>
                  <td>{s.waiting}</td>
                  <td>{s.completedInRange}</td>
                  <td>{s.urgentInRange}</td>
                  <td>{s.radiologyRequests}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {radiology && (
          <div className="card">
            <h2>الأشعة ({radiology.total} طلب، {radiology.urgent} عاجل)</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={radiology.mostRequestedExamTypes}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="examType" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#6f42c1" name="عدد الطلبات" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {pharmacy && (
          <div className="card">
            <h2>الصيدلية ({pharmacy.total} روشتة، {pharmacy.pending} قيد الانتظار)</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
              <thead><tr style={{ borderBottom: '2px solid #ddd', textAlign: 'right' }}><th style={{ padding: 8 }}>الدواء</th><th>عدد مرات الوصف</th></tr></thead>
              <tbody>
                {pharmacy.mostPrescribedMedications.map((m) => (
                  <tr key={m.medication} style={{ borderBottom: '1px solid #eee', textAlign: 'right' }}>
                    <td style={{ padding: 8 }}>{m.medication}</td><td>{m.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
