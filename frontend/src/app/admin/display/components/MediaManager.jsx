'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, apiUploadWithProgress } from '@/lib/api';

function formatBytes(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export default function MediaManager({ displayKey }) {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  // Upload form
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [durationSec, setDurationSec] = useState(10);
  const [activeFrom, setActiveFrom] = useState('');
  const [activeTo, setActiveTo] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  // Display config
  const [fit, setFit] = useState('contain');
  const [showWaitingCounts, setShowWaitingCounts] = useState(true);
  const [idleMessage, setIdleMessage] = useState('أهلًا بكم');
  const [callsSide, setCallsSide] = useState('right');
  const [videoSlotMinutes, setVideoSlotMinutes] = useState(5);
  const [imageBlockMinutes, setImageBlockMinutes] = useState(2);
  const [savingConfig, setSavingConfig] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [mediaRes, plRes] = await Promise.all([
        api('/admin/display-media'),
        displayKey ? api(`/display/media/playlist?key=${encodeURIComponent(displayKey)}`).catch(() => null) : Promise.resolve(null),
      ]);
      const list = Array.isArray(mediaRes) ? mediaRes : mediaRes?.data || [];
      setItems(list);
      if (mediaRes?.meta) setMeta(mediaRes.meta);
      const cfg = plRes?.config || plRes?.data?.config;
      if (cfg) {
        setFit(cfg.fit || 'contain');
        setShowWaitingCounts(cfg.showWaitingCounts !== false);
        setIdleMessage(cfg.idleMessage || 'أهلًا بكم');
        setCallsSide(cfg.callsSide || 'right');
        setVideoSlotMinutes(cfg.videoSlotMinutes ?? 5);
        setImageBlockMinutes(cfg.imageBlockMinutes ?? 2);
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'تعذر تحميل الوسائط' });
    } finally {
      setLoading(false);
    }
  }, [displayKey]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setMsg({ type: 'error', text: 'اختر ملفًا أولًا' });
      return;
    }
    if (!title.trim()) {
      setMsg({ type: 'error', text: 'العنوان مطلوب' });
      return;
    }
    const limits = meta?.limits;
    if (limits) {
      const isVideo = file.type.startsWith('video/');
      const maxBytes = isVideo ? limits.maxVideoBytes : limits.maxImageBytes;
      if (file.size > maxBytes) {
        setMsg({ type: 'error', text: `حجم الملف يتجاوز الحد المسموح (${formatBytes(maxBytes)})` });
        return;
      }
    }

    setUploading(true);
    setProgress(0);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim());
      fd.append('durationSec', String(durationSec));
      fd.append('enabled', String(enabled));
      if (activeFrom) fd.append('activeFrom', activeFrom);
      if (activeTo) fd.append('activeTo', activeTo);

      await apiUploadWithProgress('/admin/display-media', fd, setProgress);
      setFile(null);
      setTitle('');
      setActiveFrom('');
      setActiveTo('');
      setMsg({ type: 'success', text: 'تم رفع العنصر بنجاح' });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'فشل رفع الملف' });
    } finally {
      setUploading(false);
    }
  }

  async function handleToggleEnabled(item) {
    try {
      await api(`/admin/display-media/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  async function handleUpdateField(item, patch) {
    try {
      await api(`/admin/display-media/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setMsg({ type: 'success', text: 'تم تحديث العنصر' });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  async function handleMove(index, direction) {
    const next = [...items];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setItems(next);
    try {
      await api('/admin/display-media/order', {
        method: 'PUT',
        body: JSON.stringify({ ids: next.map((x) => x.id) }),
      });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
      await loadAll();
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api(`/admin/display-media/${id}`, { method: 'DELETE' });
      setMsg({ type: 'success', text: 'تم حذف العنصر' });
      await loadAll();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  async function handleSaveConfig(e) {
    e.preventDefault();
    setSavingConfig(true);
    setMsg(null);
    try {
      await api('/admin/display-config', {
        method: 'PUT',
        body: JSON.stringify({ fit, showWaitingCounts, idleMessage: idleMessage.trim(), callsSide, videoSlotMinutes: Number(videoSlotMinutes), imageBlockMinutes: Number(imageBlockMinutes) }),
      });
      setMsg({ type: 'success', text: 'تم حفظ إعدادات المظهر' });
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {!displayKey && (
        <div className="alert alert-warning" style={{ background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e' }}>
          تلميح: لم يتم إنشاء مفتاح شاشة العرض بعد. أنشئ المفتاح من تبويب "الرابط والصوت" لتتمكن من معاينة الوسائط والشاشة.
        </div>
      )}

      {msg && (
        <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0, marginBottom: 8, fontSize: 18 }}>رفع صورة أو فيديو لشاشة الانتظار</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 0, marginBottom: 14 }}>
          المواصفات الموصى بها: أبعاد أفقية 1920×1080، فيديو MP4 بترميز H.264 (بدون حاجة للصوت) وبحجم معقول لضمان سلاسة العرض.
        </p>

        <form onSubmit={handleUpload} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الملف (JPG, PNG, WEBP, MP4, WEBM)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="input"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>العنوان (إلزامي)</label>
              <input
                type="text"
                className="input"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: إرشادات الوقاية"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>مدة عرض الصورة (ثوانٍ: 3-120)</label>
              <input
                type="number"
                className="input"
                min={3}
                max={120}
                value={durationSec}
                onChange={(e) => setDurationSec(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'center' }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>تاريخ البدء (اختياري)</label>
              <input type="date" className="input" value={activeFrom} onChange={(e) => setActiveFrom(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>تاريخ الانتهاء (اختياري)</label>
              <input type="date" className="input" value={activeTo} onChange={(e) => setActiveTo(e.target.value)} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 18, cursor: 'pointer' }}>
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              مفعّل فورًا
            </label>
          </div>

          {uploading && (
            <div style={{ background: '#e2e8f0', borderRadius: 6, height: 10, overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, background: '#2563eb', height: '100%', transition: 'width 150ms' }} />
            </div>
          )}

          <div>
            <button type="submit" disabled={uploading} className="btn btn-primary">
              {uploading ? `جارٍ الرفع (${progress}%)...` : 'رفع إلى قائمة العرض'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>عناصر قائمة العرض ({items.length})</h2>
          {meta && (
            <div style={{ fontSize: 12, color: '#64748b' }}>
              المستعمل: {formatBytes(meta.totalBytes)} / {formatBytes(meta.limits?.maxTotalBytes)} • المساحة الحرة: {formatBytes(meta.freeBytes)}
            </div>
          )}
        </div>

        {loading ? (
          <p>جارٍ التحميل...</p>
        ) : items.length === 0 ? (
          <p style={{ color: '#94a3b8' }}>لا توجد وسائط مرفوعة بعد.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {items.map((it, idx) => {
              const previewUrl = displayKey
                ? `/api/v1/display/media/file/${it.id}?key=${encodeURIComponent(displayKey)}&v=${it.v}`
                : '';
              return (
                <div
                  key={it.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: 10,
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ width: 96, height: 54, background: '#0f172a', borderRadius: 6, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {previewUrl && it.enabled ? (
                      it.type === 'IMAGE' ? (
                        <img src={previewUrl} alt={it.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <video src={previewUrl} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      )
                    ) : (
                      <span style={{ color: '#94a3b8', fontSize: 11 }}>{it.type}</span>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 180 }}>
                    <input
                      type="text"
                      className="input"
                      defaultValue={it.title}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== it.title) handleUpdateField(it, { title: v });
                      }}
                      style={{ marginBottom: 4 }}
                    />
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {it.type === 'IMAGE' ? 'صورة' : 'فيديو'} • {formatBytes(it.size)}
                      {it.activeFrom || it.activeTo ? ` • ${it.activeFrom || '...'} → ${it.activeTo || '...'}` : ''}
                    </div>
                  </div>

                  {it.type === 'IMAGE' && (
                    <div style={{ width: 90 }}>
                      <input
                        type="number"
                        className="input"
                        min={3}
                        max={120}
                        defaultValue={it.durationSec}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v >= 3 && v <= 120 && v !== it.durationSec) handleUpdateField(it, { durationSec: v });
                        }}
                        title="مدة العرض بالثواني"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(it)}
                    className={`btn ${it.enabled ? 'btn-primary' : 'btn-outline'}`}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  >
                    {it.enabled ? 'مفعّل' : 'معطّل'}
                  </button>

                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" onClick={() => handleMove(idx, -1)} disabled={idx === 0} className="btn btn-outline" style={{ padding: '6px 10px' }}>
                      ↑
                    </button>
                    <button type="button" onClick={() => handleMove(idx, 1)} disabled={idx === items.length - 1} className="btn btn-outline" style={{ padding: '6px 10px' }}>
                      ↓
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(it)}
                    className="btn btn-outline"
                    style={{ color: '#dc2626', borderColor: '#fca5a5', padding: '6px 10px', fontSize: 12 }}
                  >
                    حذف
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>مظهر شاشة الانتظار</h2>
          {displayKey && (
            <a
              href={`/display?key=${encodeURIComponent(displayKey)}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-outline"
              style={{ textDecoration: 'none' }}
            >
              معاينة الشاشة ↗
            </a>
          )}
        </div>

        <form onSubmit={handleSaveConfig} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>ملاءمة الوسائط (fit)</label>
            <select className="input" value={fit} onChange={(e) => setFit(e.target.value)}>
              <option value="contain">احتواء كامل (contain)</option>
              <option value="cover">ملء الإطار (cover)</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>جهة بطاقات النداء</label>
            <select className="input" value={callsSide} onChange={(e) => setCallsSide(e.target.value)}>
              <option value="right">اليمين</option>
              <option value="left">اليسار</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>رسالة الترحيب عند الفراغ</label>
            <input type="text" className="input" maxLength={120} value={idleMessage} onChange={(e) => setIdleMessage(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>مدة تشغيل كل فيديو (دقائق)</label>
            <input type="number" className="input" min={1} max={60} required value={videoSlotMinutes} onChange={(e) => setVideoSlotMinutes(e.target.value)} />
            <div className="muted">يُشغَّل الفيديو الأول لهذه المدة ثم يليه التالي، ويُعاد الفيديو القصير تلقائيًا حتى تنتهي المدة. بعد آخر فيديو تعود الدورة من الأول.</div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>مدة عرض معرض الصور بين الفيديوهات (دقائق)</label>
            <input type="number" className="input" min={0} max={60} required value={imageBlockMinutes} onChange={(e) => setImageBlockMinutes(e.target.value)} />
            <div className="muted">تتحرك الصور كشريط (Carousel) وفق مدة كل صورة. اجعلها 0 لإخفاء الصور عند وجود فيديوهات. إن لم توجد فيديوهات تُعرض الصور باستمرار.</div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 18, cursor: 'pointer' }}>
            <input type="checkbox" checked={showWaitingCounts} onChange={(e) => setShowWaitingCounts(e.target.checked)} />
            عرض أعداد المنتظرين أسفل الشاشة
          </label>

          <div style={{ gridColumn: '1 / -1' }}>
            <button type="submit" disabled={savingConfig} className="btn btn-primary">
              {savingConfig ? 'جارٍ الحفظ...' : 'حفظ المظهر'}
            </button>
          </div>
        </form>
      </div>

      {deleteTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>تأكيد الحذف</h3>
            <p style={{ fontSize: 14, color: '#475569' }}>
              هل تريد حذف "{deleteTarget.title}" نهائيًا من شاشة العرض؟
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn btn-outline">إلغاء</button>
              <button type="button" onClick={confirmDelete} className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }}>حذف</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
