'use client';

import { useCallback, useEffect, useState } from 'react';
import AdminNav from '../components/AdminNav';
import { api, getToken, requireRole } from '@/lib/api';

function formatBytes(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('ar-EG');
}

const TRIGGER_LABELS = {
  SCHEDULED: 'مجدولة',
  CATCHUP: 'تعويضية',
  MANUAL: 'يدوية',
  CLI: 'سطر الأوامر',
  PRE_UPDATE: 'قبل التحديث',
};

const STATUS_LABELS = {
  RUNNING: 'قيد التشغيل',
  OK: 'ناجحة',
  FAILED: 'فاشلة',
  VERIFY_FAILED: 'فشل التحقق',
};

export default function AdminBackupsPage() {
  const [status, setStatus] = useState(null);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [runningNow, setRunningNow] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [timesText, setTimesText] = useState('22:00');
  const [daily, setDaily] = useState(14);
  const [weekly, setWeekly] = useState(8);
  const [monthly, setMonthly] = useState(6);
  const [encrypt, setEncrypt] = useState(false);
  const [extraDir, setExtraDir] = useState('');
  const [includeDisplayMedia, setIncludeDisplayMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingExtra, setTestingExtra] = useState(false);
  const [downloadTarget, setDownloadTarget] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [stRes, listRes] = await Promise.all([
        api('/admin/backups/status'),
        api('/admin/backups?limit=30'),
      ]);
      const st = stRes?.data || stRes || null;
      const list = Array.isArray(listRes) ? listRes : listRes?.data || [];
      setStatus(st);
      setRuns(list);
      setRunningNow(Boolean(st?.running));
      if (st?.config) {
        setEnabled(Boolean(st.config.enabled));
        setTimesText((st.config.times || ['22:00']).join(', '));
        setDaily(st.config.retention?.daily ?? 14);
        setWeekly(st.config.retention?.weekly ?? 8);
        setMonthly(st.config.retention?.monthly ?? 6);
        setEncrypt(Boolean(st.config.encrypt));
        setExtraDir(st.config.extraDir || '');
        setIncludeDisplayMedia(Boolean(st.config.includeDisplayMedia));
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'تعذر تحميل بيانات النسخ الاحتياطي' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (requireRole('ADMIN')) loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!runningNow) return;
    const timer = setInterval(async () => {
      try {
        const stRes = await api('/admin/backups/status');
        const st = stRes?.data || stRes;
        if (st && !st.running) {
          setRunningNow(false);
          loadAll();
        }
      } catch {}
    }, 2000);
    return () => clearInterval(timer);
  }, [runningNow, loadAll]);

  async function handleRunNow() {
    setMsg(null);
    try {
      await api('/admin/backups/run', { method: 'POST' });
      setRunningNow(true);
      setMsg({ type: 'success', text: 'بدأت عملية النسخ الاحتياطي في الخلفية...' });
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'تعذر بدء النسخ الاحتياطي' });
    }
  }

  async function handleSaveConfig(e) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const times = timesText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await api('/admin/backups/config', {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          times,
          retention: { daily: Number(daily), weekly: Number(weekly), monthly: Number(monthly) },
          encrypt,
          extraDir: extraDir.trim(),
          includeDisplayMedia,
        }),
      });
      setMsg({ type: 'success', text: 'تم حفظ إعدادات النسخ الاحتياطي' });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'تعذر حفظ الإعدادات' });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestExtraDir() {
    setTestingExtra(true);
    setMsg(null);
    try {
      const res = await api('/admin/backups/config/test-extra-dir', {
        method: 'POST',
        body: JSON.stringify({ extraDir: extraDir.trim() }),
      });
      const r = res?.data || res;
      setMsg({ type: r?.ok ? 'success' : 'error', text: r?.message || 'تم الاختبار' });
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'فشل اختبار المجلد الخارجي' });
    } finally {
      setTestingExtra(false);
    }
  }

  async function performDownload(run) {
    setDownloadTarget(null);
    try {
      const token = getToken();
      const res = await fetch(`/api/v1/admin/backups/${run._id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'فشل تنزيل النسخة');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = run.fileName || 'clinic-backup.tar.gz';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'تعذر تنزيل النسخة' });
    }
  }

  return (
    <div className="container" dir="rtl">
      <AdminNav />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>النسخ الاحتياطي التلقائي</h1>
        <button
          type="button"
          onClick={handleRunNow}
          disabled={runningNow}
          className="btn btn-primary"
        >
          {runningNow ? 'جارٍ أخذ النسخة...' : 'نسخة الآن'}
        </button>
      </div>

      {msg && (
        <div
          className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}
          style={{ marginBottom: 16 }}
        >
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="card">جارٍ التحميل...</div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 20 }}>
            <div className="card">
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>آخر نسخة ناجحة</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {status?.lastOk ? formatDate(status.lastOk.finishedAt) : 'لا توجد'}
              </div>
              <div style={{ fontSize: 13, color: '#475569', marginTop: 6 }}>
                الحجم: {formatBytes(status?.lastOk?.sizeBytes)} •{' '}
                {status?.lastOk?.encrypted ? 'مشفرة' : 'غير مشفرة'}
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>النسخة الخارجية</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {!status?.config?.extraDir
                  ? 'غير مضبوطة'
                  : status?.lastOk?.extra?.status === 'OK'
                  ? 'متزامنة بنجاح'
                  : status?.lastOk?.extra?.status === 'FAILED'
                  ? 'فشلت'
                  : 'بانتظار التشغيل'}
              </div>
              {status?.lastOk?.extra?.message && (
                <div style={{ fontSize: 12, color: '#475569', marginTop: 6 }}>{status.lastOk.extra.message}</div>
              )}
            </div>

            <div className="card">
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>المساحة الحرة للنسخ</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {status?.disk?.available ? formatBytes(status.disk.freeBytes) : 'غير متاح'}
              </div>
              {status?.disk?.lowSpace && (
                <div style={{ fontSize: 12, color: '#dc2626', marginTop: 6 }}>تحذير: المساحة الحرة منخفضة</div>
              )}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <h2 style={{ marginTop: 0, marginBottom: 16, fontSize: 18 }}>إعدادات الجدولة والتخزين</h2>
            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                تفعيل النسخ الاحتياطي التلقائي
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 }}>
                    أوقات التشغيل (HH:mm مفصولة بفاصلة)
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={timesText}
                    onChange={(e) => setTimesText(e.target.value)}
                    placeholder="22:00"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 }}>الاحتفاظ اليومي</label>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={90}
                    value={daily}
                    onChange={(e) => setDaily(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 }}>الاحتفاظ الأسبوعي</label>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={52}
                    value={weekly}
                    onChange={(e) => setWeekly(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 }}>الاحتفاظ الشهري</label>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={36}
                    value={monthly}
                    onChange={(e) => setMonthly(e.target.value)}
                  />
                </div>
              </div>

              <div
                style={{
                  border: '1px solid #fcd34d',
                  background: '#fffbeb',
                  color: '#78350f',
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 13,
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={encrypt}
                    onChange={(e) => setEncrypt(e.target.checked)}
                  />
                  تشفير النسخ الاحتياطية (AES-256-GCM عبر BACKUP_PASSPHRASE)
                </label>
                <div>
                  تنبيه مهم: ضياع كلمة سر التشفير (BACKUP_PASSPHRASE) يعني ضياع النسخ المشفرة نهائيًا ولا يمكن استرجاعها بأي طريقة.
                </div>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={includeDisplayMedia}
                    onChange={(e) => setIncludeDisplayMedia(e.target.checked)}
                  />
                  تضمين وسائط شاشة الانتظار (صور وفيديو) في النسخة الاحتياطية
                </label>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  ملاحظة: تضمين الفيديوهات قد يزيد حجم النسخة الاحتياطية بشكل كبير. عند تعطيله، تُحفظ قائمة العناصر في manifest لإعادة رفعها عند الحاجة.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 }}>
                  مسار النسخة الخارجية (اختياري، مسار مطلق)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    className="input"
                    style={{ flex: 1 }}
                    value={extraDir}
                    onChange={(e) => setExtraDir(e.target.value)}
                    placeholder="مثال: D:\ClinicBackups"
                  />
                  <button
                    type="button"
                    onClick={handleTestExtraDir}
                    disabled={testingExtra}
                    className="btn btn-outline"
                  >
                    {testingExtra ? 'جارٍ الاختبار...' : 'اختبار الوصول'}
                  </button>
                </div>
              </div>

              <div>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, marginBottom: 16, fontSize: 18 }}>سجل آخر 30 تشغيلًا</h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>الوقت</th>
                    <th>النوع</th>
                    <th>الحالة</th>
                    <th>الحجم</th>
                    <th>المدة</th>
                    <th>الخارجية</th>
                    <th>تنزيل</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r._id}>
                      <td>{formatDate(r.startedAt)}</td>
                      <td>{TRIGGER_LABELS[r.trigger] || r.trigger}</td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background: r.status === 'OK' ? '#dcfce7' : r.status === 'RUNNING' ? '#dbeafe' : '#fee2e2',
                            color: r.status === 'OK' ? '#166534' : r.status === 'RUNNING' ? '#1e40af' : '#991b1b',
                          }}
                        >
                          {STATUS_LABELS[r.status] || r.status}
                        </span>
                      </td>
                      <td>{formatBytes(r.sizeBytes)}</td>
                      <td>{r.durationMs ? `${(r.durationMs / 1000).toFixed(1)} ث` : '—'}</td>
                      <td>
                        {r.extra?.configured
                          ? r.extra.status === 'OK'
                            ? '✓'
                            : r.extra.status === 'FAILED'
                            ? '⚠ فشل'
                            : '—'
                          : '—'}
                      </td>
                      <td>
                        {r.status === 'OK' && r.fileName ? (
                          <button
                            type="button"
                            onClick={() => (r.encrypted ? performDownload(r) : setDownloadTarget(r))}
                            className="btn btn-outline"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                          >
                            تنزيل
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {runs.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: '#94a3b8', padding: 20 }}>
                        لا توجد سجلات نسخ احتياطي بعد
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {downloadTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h3 style={{ marginTop: 0, marginBottom: 8 }}>تنبيه أمان قبل التنزيل</h3>
            <p style={{ fontSize: 14, color: '#475569', marginBottom: 16 }}>
              هذه النسخة غير مشفرة وتحتوي على بيانات العيادة والمرضى. احفظها في مكان آمن ولا تشاركها.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setDownloadTarget(null)} className="btn btn-outline">
                إلغاء
              </button>
              <button type="button" onClick={() => performDownload(downloadTarget)} className="btn btn-primary">
                متابعة التنزيل
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
