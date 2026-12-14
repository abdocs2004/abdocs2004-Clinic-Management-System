'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import DentalChart from '../../../components/dental/DentalChart';
import ToothPanel from './ToothPanel';
import TreatmentPlanPanel from './TreatmentPlanPanel';
import { useDentalChart } from './useDentalChart';
import { composeDentalSummary } from './composeDentalSummary';

export default function DentalWorkspace({ visit, onFillSummary }) {
  const patientId = visit?.patient?._id || visit?.patient;
  const visitId = visit?._id;
  const { chart, procedures, visitEntries, loading, error, refresh, changeMode } = useDentalChart(patientId, visitId);
  const [tab, setTab] = useState('chart'); // 'chart' | 'plan'
  const [selectedFdi, setSelectedFdi] = useState(null);
  const [prefillPlanItem, setPrefillPlanItem] = useState(null);
  const [mouthModalProc, setMouthModalProc] = useState(null);
  const [mouthNotes, setMouthNotes] = useState('');
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');

  const todayFdis = Array.from(new Set(visitEntries.filter((e) => e.fdi).map((e) => e.fdi)));
  const mouthProcedures = procedures.filter((p) => p.scope === 'MOUTH');

  const handleSaveMouthProc = async (e) => {
    e.preventDefault();
    if (!mouthModalProc) return;
    try {
      await api(`/visits/${visitId}/dental-entries`, {
        method: 'POST',
        body: JSON.stringify({
          scope: 'MOUTH',
          procedureId: mouthModalProc._id,
          notes: mouthNotes.trim() || undefined,
        }),
      });
      setMouthModalProc(null);
      setMouthNotes('');
      await refresh();
    } catch {}
  };

  const handleVoid = async () => {
    if (!voidTarget) return;
    const id = voidTarget._id;
    setVoidTarget(null);
    try {
      await api(`/visits/${visitId}/dental-entries/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: voidReason.trim() || undefined }),
      });
      setVoidReason('');
      await refresh();
    } catch {}
  };

  const handleFill = () => {
    const summary = composeDentalSummary(visitEntries);
    onFillSummary?.(summary);
  };

  return (
    <div className="card" style={{ marginBottom: 20, border: '2px solid #bae6fd' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>مخطط الأسنان وسجل الكشف</h2>
        {visitEntries.length > 0 && (
          <button type="button" onClick={handleFill} className="btn btn-outline" style={{ fontSize: 13 }}>
            تعبئة التشخيص والعلاج من سجل الأسنان
          </button>
        )}
      </div>

      <div className="tabs" style={{ marginBottom: 12 }}>
        <button type="button" className={`tab ${tab === 'chart' ? 'active' : ''}`} onClick={() => setTab('chart')}>
          اللوحة
        </button>
        <button type="button" className={`tab ${tab === 'plan' ? 'active' : ''}`} onClick={() => setTab('plan')}>
          خطة العلاج
        </button>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
      {loading ? (
        <p>جارٍ تحميل مخطط الأسنان...</p>
      ) : tab === 'plan' ? (
        <TreatmentPlanPanel
          patientId={patientId}
          visitId={visitId}
          procedures={procedures}
          onPlanChanged={refresh}
          onExecuteItem={(item) => {
            if (item.scope === 'MOUTH') {
              const p = procedures.find((x) => x._id === item.procedure);
              if (p) setMouthModalProc(p);
            } else {
              setPrefillPlanItem(item);
              setSelectedFdi(item.fdi);
              setTab('chart');
            }
          }}
        />
      ) : (
        <>
          {mouthProcedures.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12, padding: '8px 10px', background: '#f1f5f9', borderRadius: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>إجراءات الفم كله:</span>
              {mouthProcedures.map((mp) => (
                <button
                  key={mp._id}
                  type="button"
                  onClick={() => { setMouthModalProc(mp); setMouthNotes(''); }}
                  className="btn btn-outline"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                >
                  {mp.nameAr}
                </button>
              ))}
            </div>
          )}

          <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: selectedFdi ? '1.3fr 1fr' : '1fr', gap: 16, alignItems: 'start' }}>
            <DentalChart
              mode={chart.dentitionMode}
              onModeChange={changeMode}
              teethStates={chart.teeth}
              selectedFdi={selectedFdi}
              todayFdis={todayFdis}
              plannedFdis={chart.plannedFdis || []}
              onSelect={(fdi) => { setPrefillPlanItem(null); setSelectedFdi(fdi); }}
            />

            {selectedFdi && (
              <ToothPanel
                fdi={selectedFdi}
                patientId={patientId}
                visitId={visitId}
                toothState={chart.teeth?.[selectedFdi]}
                procedures={procedures}
                prefillPlanItem={prefillPlanItem}
                onSaved={refresh}
                onClose={() => { setSelectedFdi(null); setPrefillPlanItem(null); }}
              />
            )}
          </div>
        </>
      )}

      {visitEntries.length > 0 && (
        <div style={{ marginTop: 16, borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 15 }}>ما سُجّل في هذه الزيارة ({visitEntries.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {visitEntries.map((e) => (
              <div
                key={e._id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: '#f8fafc',
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>{e.scope === 'MOUTH' ? 'الفم كله' : e.fdi}</strong> — {e.procedureName || 'شكوى'}
                  {e.procedureName && (e.sessionNo > 1 || e.needsMoreSessions) && (
                    <span style={{ color: '#64748b' }}>
                      {' '}({e.sessionNo > 1 ? `الجلسة ${e.sessionNo}` : 'الجلسة 1'}
                      {e.needsMoreSessions && !e.abandonedAt ? '، تحتاج جلسات أخرى' : ''})
                    </span>
                  )}
                  {e.complaint && <span style={{ color: '#475569' }}> • {e.complaint}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => setVoidTarget(e)}
                  className="btn btn-outline"
                  style={{ color: '#dc2626', borderColor: '#fca5a5', padding: '3px 8px', fontSize: 12 }}
                >
                  إلغاء
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {mouthModalProc && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>{mouthModalProc.nameAr} (الفم كله)</h3>
            <form onSubmit={handleSaveMouthProc}>
              <input
                type="text"
                className="input"
                value={mouthNotes}
                onChange={(e) => setMouthNotes(e.target.value)}
                placeholder="ملاحظات (اختياري)"
                style={{ marginBottom: 12 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setMouthModalProc(null)} className="btn btn-outline">إلغاء</button>
                <button type="submit" className="btn btn-primary">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {voidTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>تأكيد إلغاء المدخل</h3>
            <p style={{ fontSize: 13, color: '#475569' }}>
              هل تريد إلغاء مدخل السن {voidTarget.fdi}؟
            </p>
            <input
              type="text"
              className="input"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="سبب التصحيح (اختياري)"
              style={{ marginBottom: 12 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setVoidTarget(null)} className="btn btn-outline">تراجع</button>
              <button type="button" onClick={handleVoid} className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }}>تأكيد الإلغاء</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
