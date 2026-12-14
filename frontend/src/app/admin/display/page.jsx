'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../../lib/api';
import { unlock, announceCall, hasArabicVoice, listVoices, waitForVoices } from '../../../lib/announcer';
import AdminNav from '../components/AdminNav';
import MediaManager from './components/MediaManager';

export default function AdminDisplayPage() {
  const [settings, setSettings] = useState(null);
  const [clinicName, setClinicName] = useState('');
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('link');

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 2500); };
  const load = useCallback(() => {
    api('/admin/display-settings')
      .then((data) => {
        setSettings(data);
        setClinicName(data.clinicName || '');
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => { if (requireRole('ADMIN')) load(); }, [load]);

  const generateKey = async () => {
    setError('');
    try {
      await api('/admin/display-settings/key', { method: 'POST' });
      setConfirmRegen(false);
      await load();
      flash('تم إنشاء رابط شاشة العرض بنجاح');
    } catch (e) { setError(e.message); }
  };

  const saveClinicName = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/admin/display-settings', { method: 'PATCH', body: JSON.stringify({ clinicName }) });
      await load();
      flash('تم حفظ اسم العيادة');
    } catch (e) { setError(e.message); }
  };

  const testVoice = async () => {
    unlock();
    await waitForVoices();
    const all = listVoices();
    setVoiceInfo({ hasArabic: hasArabicVoice(), total: all.length });
    announceCall({ code: 'ب-001', roomName: 'غرفة 1' });
  };

  const fullUrl = settings?.key && typeof window !== 'undefined'
    ? `${window.location.origin}/display?key=${settings.key}`
    : '';

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>إعدادات شاشة العرض</h1>
      <AdminNav />
      <div className="tabs" style={{ marginBottom: 16 }}>
        <button type="button" className={`tab ${tab === 'link' ? 'active' : ''}`} onClick={() => setTab('link')}>
          الرابط والصوت
        </button>
        <button type="button" className={`tab ${tab === 'media' ? 'active' : ''}`} onClick={() => setTab('media')}>
          الوسائط والمظهر
        </button>
      </div>
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      {tab === 'media' ? (
        <MediaManager displayKey={settings?.key || ''} />
      ) : (
        <>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>رابط الشاشة</h2>
        <p style={{ margin: '8px 0', color: '#555' }}>الحالة: {settings?.configured ? 'مُعدّ وجاهز' : 'غير مُعدّ بعد'}</p>
        {!settings?.configured ? (
          <button type="button" className="btn btn-primary" onClick={generateKey}>إنشاء الرابط</button>
        ) : (
          <div>
            <input type="text" readOnly value={fullUrl} style={{ direction: 'ltr', textAlign: 'left', marginBottom: 10, width: '100%', padding: 8 }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => { navigator.clipboard?.writeText(fullUrl); flash('تم نسخ الرابط'); }}>نسخ الرابط</button>
              <a href={fullUrl} target="_blank" rel="noopener noreferrer" className="btn btn-success btn-sm" style={{ textDecoration: 'none' }}>فتح في تبويب جديد</a>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmRegen(true)}>تجديد الرابط</button>
            </div>
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>اسم العيادة على الشاشة</h2>
        <form onSubmit={saveClinicName} style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          <input type="text" required maxLength={80} value={clinicName} onChange={(e) => setClinicName(e.target.value)} style={{ flex: 1, padding: 8 }} />
          <button type="submit" className="btn btn-primary">حفظ</button>
        </form>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>اختبار الصوت وتعليمات التشغيل</h2>
        <button type="button" className="btn btn-secondary" style={{ marginTop: 8 }} onClick={testVoice}>اختبار الصوت</button>
        {voiceInfo && (
          <p style={{ marginTop: 8, color: voiceInfo.hasArabic ? '#155724' : '#856404' }}>
            {voiceInfo.hasArabic ? 'يوجد صوت عربي متاح' : 'لا يوجد صوت عربي (سيتم تشغيل النغمة فقط)'} — إجمالي الأصوات المتاحة: {voiceInfo.total}
          </p>
        )}
        <p style={{ marginTop: 12, fontSize: 13, color: '#666' }}>
          التشغيل: افتح الرابط على متصفح التلفاز، اضغط مرة واحدة لتفعيل الصوت، ثم اضغط F11 لملء الشاشة.
        </p>
      </div>

      {confirmRegen && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h2>تأكيد تجديد الرابط</h2>
            <p style={{ margin: '10px 0 16px' }}>سيتم إبطال الرابط القديم فورًا ولن تعمل الشاشات المفتوحة به. هل تريد المتابعة؟</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-danger" style={{ flex: 1 }} onClick={generateKey}>نعم، تجديد الرابط</button>
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setConfirmRegen(false)}>إلغاء</button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
