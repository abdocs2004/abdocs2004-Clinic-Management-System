'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, apiPaginated, apiUpload, apiBlob, can, getUser } from '../../../lib/api';

const CATEGORY_LABELS = {
  EXTERNAL_REPORT: 'تقرير خارجي',
  LAB_RESULT: 'نتيجة تحليل',
  IMAGING: 'أشعة',
  PRESCRIPTION: 'وصفة طبية',
  OTHER: 'أخرى'
};

// تصنيفات تُنشأ تلقائيًا من النظام (لا تُرفع يدويًا)
const SYSTEM_LABELS = { MEDICAL_REPORT: 'تقرير طبي', INVOICE: 'فاتورة' };
const ALL_LABELS = { ...CATEGORY_LABELS, ...SYSTEM_LABELS };

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function AttachmentsTab({ patientId }) {
  const [user, setUser] = useState(null);
  const [items, setItems] = useState([]);
  const [maxUploadMB, setMaxUploadMB] = useState(10);
  const [form, setForm] = useState({ category: 'OTHER', title: '', description: '', file: null });
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removeReason, setRemoveReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { setUser(getUser()); }, []);

  const load = useCallback(() => {
    if (!patientId) return;
    apiPaginated(`/patients/${patientId}/attachments`)
      .then(({ data, meta }) => {
        setItems(data || []);
        if (meta?.maxUploadMB) setMaxUploadMB(meta.maxUploadMB);
      })
      .catch((e) => setError(e.message));
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  const handleUpload = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!form.file) { setError('يرجى اختيار ملف'); return; }
    if (form.file.size > maxUploadMB * 1024 * 1024) {
      setError(`حجم الملف يتجاوز الحد المسموح (${maxUploadMB} MB)`);
      return;
    }

    const fd = new FormData();
    fd.append('category', form.category);
    fd.append('title', form.title);
    if (form.description) fd.append('description', form.description);
    fd.append('file', form.file);

    setUploading(true);
    try {
      await apiUpload(`/patients/${patientId}/attachments`, fd);
      setForm({ category: 'OTHER', title: '', description: '', file: null });
      setNotice('تم رفع المرفق بنجاح');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const viewAttachment = async (att) => {
    setError('');
    try {
      const blob = await apiBlob(`/patients/${patientId}/attachments/${att.id}/download`);
      const url = URL.createObjectURL(blob);
      if (att.mimeType === 'application/pdf') {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        setPreviewTitle(att.title);
        setPreviewUrl(url);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const downloadAttachment = async (att) => {
    setError('');
    try {
      const blob = await apiBlob(`/patients/${patientId}/attachments/${att.id}/download?download=1`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalName || 'attachment';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(err.message);
    }
  };

  const submitRemove = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/patients/${patientId}/attachments/${removeTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: removeReason })
      });
      setRemoveTarget(null);
      setRemoveReason('');
      setNotice('تم حذف المرفق');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewTitle('');
  };

  return (
    <div>
      {error && <p style={{ color: '#c0392b', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', marginBottom: 10 }}>{notice}</p>}

      {can(user, 'attachments:upload') && (
        <form onSubmit={handleUpload} className="card" style={{ marginBottom: 14, background: '#f8f9fa' }}>
          <h3 style={{ marginBottom: 10 }}>رفع مرفق جديد</h3>
          <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 10 }}>
            <div className="form-group">
              <label>التصنيف</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>العنوان *</label>
              <input type="text" required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
          </div>
          <div className="form-group">
            <label>الوصف (اختياري)</label>
            <input type="text" maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="form-group">
            <label>الملف (PDF أو صورة JPG/PNG/WEBP — الحد الأقصى {maxUploadMB} MB) *</label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={uploading}>
            {uploading ? 'جارٍ الرفع…' : 'رفع المرفق'}
          </button>
        </form>
      )}

      {items.length === 0 ? (
        <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد مرفقات لهذا المريض</p>
      ) : items.map((att) => (
        <div key={att.id} className="card" style={{ margin: '8px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <b>{att.mimeType === 'application/pdf' ? '📄' : '🖼️'} {att.title}</b>{' '}
            <span className="badge" style={{ background: '#e7f3ff', color: '#0c5460' }}>{ALL_LABELS[att.category] || att.category}</span>
            {att.description && <p style={{ fontSize: 13, color: '#555', marginTop: 4 }}>{att.description}</p>}
            <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
              {new Date(att.createdAt).toLocaleDateString('ar-EG')} • {att.uploadedBy?.name || '—'} • {formatSize(att.size)}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => viewAttachment(att)}>عرض</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadAttachment(att)}>تنزيل</button>
            {can(user, 'attachments:remove') && (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => { setRemoveTarget(att); setRemoveReason(''); }}>حذف</button>
            )}
          </div>
        </div>
      ))}

      {previewUrl && (
        <div className="modal-overlay" onClick={closePreview}>
          <div className="card" style={{ maxWidth: 720, width: '100%', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 10 }}>{previewTitle}</h3>
            <img src={previewUrl} alt={previewTitle} style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 6 }} />
            <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 10 }} onClick={closePreview}>إغلاق</button>
          </div>
        </div>
      )}

      {removeTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h3>حذف المرفق: {removeTarget.title}</h3>
            <form onSubmit={submitRemove} style={{ marginTop: 10 }}>
              <div className="form-group">
                <label>سبب الحذف (3 أحرف على الأقل)</label>
                <textarea rows="3" required minLength={3} value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-danger" style={{ flex: 1 }}>تأكيد الحذف</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setRemoveTarget(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

