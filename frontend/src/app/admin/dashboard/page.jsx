'use client';
import { useState, useEffect } from 'react';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminDashboardPage() {
  const [stats, setStats] = useState(null);
  const [stuckVisits, setStuckVisits] = useState([]);
  const [closingVisit, setClosingVisit] = useState(null);
  const [closeReason, setCloseReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = () => {
    Promise.all([api('/admin/dashboard'), api('/admin/visits/stuck')])
      .then(([dashboardStats, stuck]) => {
        setStats(dashboardStats);
        setStuckVisits(stuck || []);
      })
      .catch((exception) => setError(exception.message));
  };

  useEffect(() => {
    if (!requireRole('ADMIN')) return;
    loadData();
  }, []);

  const submitForceClose = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/admin/visits/${closingVisit._id}/force-close`, {
        method: 'POST',
        body: JSON.stringify({ reason: closeReason })
      });
      setClosingVisit(null);
      setCloseReason('');
      setNotice('تم إغلاق الزيارة المعلّقة بنجاح');
      loadData();
    } catch (exception) {
      setError(exception.message);
    }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>لوحة تحكم الإدارة</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      {stats && (
        <>
          <h2 style={{ marginBottom: 10 }}>إحصائيات عامة</h2>
          <div className="stat-grid">
            <div className="stat-card"><div className="stat-value">{stats.totalPatients}</div><div className="stat-label">إجمالي المرضى</div></div>
            <div className="stat-card"><div className="stat-value">{stats.totalVisits}</div><div className="stat-label">إجمالي الزيارات</div></div>
            <div className="stat-card" style={{ borderTopColor: '#17a2b8' }}><div className="stat-value">{stats.todaysPatients}</div><div className="stat-label">مرضى اليوم</div></div>
            <div className="stat-card" style={{ borderTopColor: '#17a2b8' }}><div className="stat-value">{stats.todaysVisits}</div><div className="stat-label">زيارات اليوم</div></div>
            <div className="stat-card" style={{ borderTopColor: '#ffc107' }}><div className="stat-value">{stats.waiting}</div><div className="stat-label">في الانتظار</div></div>
            <div className="stat-card" style={{ borderTopColor: '#dc3545' }}><div className="stat-value">{stats.urgent}</div><div className="stat-label">حالات عاجلة</div></div>
            <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{stats.completed}</div><div className="stat-label">زيارات مكتملة اليوم</div></div>
            <div className="stat-card" style={{ borderTopColor: '#6c757d' }}><div className="stat-value">{stats.cancelled}</div><div className="stat-label">زيارات ملغاة اليوم</div></div>
          </div>

          <h2 style={{ margin: '20px 0 10px' }}>الطاقم الطبي والتخصصات</h2>
          <div className="stat-grid">
            <div className="stat-card"><div className="stat-value">{stats.totalDoctors}</div><div className="stat-label">إجمالي الأطباء</div></div>
            <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{stats.activeDoctors}</div><div className="stat-label">أطباء نشطون</div></div>
            <div className="stat-card"><div className="stat-value">{stats.totalSpecialties}</div><div className="stat-label">التخصصات النشطة</div></div>
            <div className="stat-card"><div className="stat-value">{stats.totalPrescriptions}</div><div className="stat-label">إجمالي الروشتات</div></div>
            <div className="stat-card"><div className="stat-value">{stats.totalRadiologyRequests}</div><div className="stat-label">طلبات الأشعة</div></div>
          </div>
        </>
      )}

      {stuckVisits.length > 0 && (
        <div className="card" style={{ marginTop: 20, borderRight: '4px solid #dc3545' }}>
          <h2 style={{ marginBottom: 10, color: '#842029' }}>زيارات كشف معلّقة من أيام سابقة ({stuckVisits.length})</h2>
          {stuckVisits.map((visit) => (
            <div key={visit._id} className="card" style={{ margin: '8px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <b>{visit.patient?.fullName}</b> ({visit.patient?.serialNumber}) — {visit.specialty?.name} — د. {visit.doctor?.name}
                <div style={{ fontSize: 13, color: '#666' }}>تاريخ الزيارة: {new Date(visit.visitDate).toLocaleDateString('ar-EG')}</div>
              </div>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => { setClosingVisit(visit); setCloseReason(''); }}>إغلاق</button>
            </div>
          ))}
        </div>
      )}

      {closingVisit && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 440, width: '100%' }}>
            <h2>إغلاق زيارة معلّقة</h2>
            <p style={{ margin: '8px 0 12px', color: '#555' }}>المريض: {closingVisit.patient?.fullName}</p>
            <form onSubmit={submitForceClose}>
              <div className="form-group">
                <label>سبب الإغلاق (3 أحرف على الأقل)</label>
                <textarea rows="3" required minLength={3} value={closeReason} onChange={(e) => setCloseReason(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-danger" style={{ flex: 1 }}>تأكيد الإغلاق</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setClosingVisit(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
