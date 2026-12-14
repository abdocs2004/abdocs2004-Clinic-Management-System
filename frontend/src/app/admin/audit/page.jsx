'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, apiPaginated, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

const ACTION_LABELS = {
  LOGIN_SUCCESS: 'تسجيل دخول ناجح',
  LOGIN_FAILED: 'محاولة دخول فاشلة',
  LOGIN: 'تسجيل دخول',
  PASSWORD_CHANGED: 'تغيير كلمة المرور',
  PASSWORD_RESET: 'إعادة تعيين كلمة المرور',
  USER_CREATED: 'إنشاء مستخدم',
  USER_STATUS_CHANGED: 'تغيير حالة مستخدم',
  DOCTOR_CREATED: 'إضافة طبيب',
  DOCTOR_UPDATED: 'تعديل طبيب',
  DOCTOR_ACTIVATED: 'تفعيل طبيب',
  DOCTOR_DEACTIVATED: 'تعطيل طبيب',
  DOCTOR_DELETED: 'حذف طبيب',
  PATIENT_CREATED: 'تسجيل مريض',
  PATIENT_UPDATED: 'تعديل مريض',
  PATIENT_DEACTIVATED: 'إلغاء تفعيل مريض',
  PATIENT_REACTIVATED: 'إعادة تفعيل مريض',
  PATIENT_HISTORY_VIEWED: 'عرض سجل مريض',
  PATIENT_CONSENT_CHANGED: 'تغيير موافقة الرسائل',
  PATIENT_CLINICAL_PROFILE_UPDATED: 'تحديث الملف الطبي الثابت',
  PATIENT_TIMELINE_VIEWED: 'عرض الخط الزمني للمريض',
  ATTACHMENT_UPLOADED: 'رفع مرفق طبي',
  ATTACHMENT_DOWNLOADED: 'عرض/تنزيل مرفق طبي',
  ATTACHMENT_REMOVED: 'حذف مرفق طبي',
  VISIT_CREATED: 'تسجيل زيارة',
  VISIT_CALLED: 'نداء مريض',
  VISIT_RECALLED: 'إعادة نداء مريض',
  VISIT_POSTPONED: 'تأجيل زيارة',
  VISIT_REASSIGNED: 'تحويل زيارة لطبيب آخر',
  ROOM_CREATED: 'إنشاء غرفة',
  ROOM_UPDATED: 'تعديل غرفة',
  DOCTOR_ROOM_ASSIGNED: 'إسناد غرفة لطبيب',
  DISPLAY_KEY_GENERATED: 'إنشاء مفتاح شاشة العرض',
  DISPLAY_KEY_REGENERATED: 'تجديد مفتاح شاشة العرض',
  CLINIC_SETTINGS_UPDATED: 'تحديث إعدادات العيادة',
  BACKUP_RUN: 'تشغيل نسخة احتياطية',
  BACKUP_CONFIG_UPDATED: 'تحديث إعدادات النسخ الاحتياطي',
  BACKUP_DOWNLOADED: 'تنزيل نسخة احتياطية',
  BACKUP_PRUNED: 'تنظيف نسخ احتياطية قديمة',
  DISPLAY_MEDIA_ADDED: 'إضافة وسيط لشاشة العرض',
  DISPLAY_MEDIA_UPDATED: 'تعديل وسيط شاشة العرض',
  DISPLAY_MEDIA_REORDERED: 'إعادة ترتيب وسائط الشاشة',
  DISPLAY_MEDIA_REMOVED: 'حذف وسيط من شاشة العرض',
  DISPLAY_CONFIG_UPDATED: 'تحديث مظهر شاشة العرض',
  DENTAL_ENTRY_CREATED: 'إضافة سجل سن',
  DENTAL_ENTRY_UPDATED: 'تعديل سجل سن',
  DENTAL_ENTRY_VOIDED: 'إلغاء سجل سن',
  DENTAL_DENTITION_CHANGED: 'تغيير نوع الأسنان',
  DENTAL_PROCEDURE_CREATED: 'إضافة إجراء أسنان',
  DENTAL_PROCEDURE_UPDATED: 'تعديل إجراء أسنان',
  DENTAL_PLAN_ITEM_CREATED: 'إضافة بند خطة علاج',
  DENTAL_PLAN_ITEM_UPDATED: 'تعديل بند خطة علاج',
  DENTAL_PLAN_ITEM_CANCELLED: 'إلغاء بند خطة علاج',
  DENTAL_PRINTED: 'طباعة سجل/خطة أسنان',
  CLINIC_PROFILE_UPDATED: 'تحديث بيانات العيادة',
  SERVICE_CREATED: 'إضافة خدمة',
  SERVICE_UPDATED: 'تعديل خدمة',
  INVOICE_CREATED: 'إنشاء فاتورة',
  INVOICE_ISSUED: 'إصدار فاتورة',
  INVOICE_UPDATED: 'تعديل فاتورة',
  INVOICE_VOIDED: 'إلغاء فاتورة',
  DISCOUNT_APPLIED: 'تطبيق خصم',
  PAYMENT_RECEIVED: 'استلام دفعة',
  REFUND_ISSUED: 'إصدار استرداد',
  SHIFT_OPENED: 'فتح وردية',
  SHIFT_CLOSED: 'إغلاق وردية',
  CASH_MOVEMENT_ADDED: 'إضافة حركة نقدية',
  SHIFT_REVIEWED: 'اعتماد وردية',
  DAY_CLOSED: 'إقفال يوم',
  DAY_REOPENED: 'إعادة فتح يوم',
  BILLING_CONFIG_UPDATED: 'تحديث إعدادات الفوترة',
  REPORT_EXPORTED: 'تصدير تقرير مالي',
  VISIT_MARKED_URGENT: 'تعليم كعاجل',
  VISIT_UNMARKED_URGENT: 'إلغاء العاجل',
  VISIT_CANCELLED: 'إلغاء زيارة',
  VISIT_AUTO_CANCELLED: 'إغلاق زيارة تلقائيًا',
  VISIT_FORCE_CLOSED: 'إغلاق زيارة قسريًا',
  CONSULTATION_STARTED: 'بدء الكشف',
  CONSULTATION_COMPLETED: 'إتمام الكشف',
  PRESCRIPTION_CREATED: 'إنشاء روشتة',
  MEDICATION_DISPENSED: 'صرف دواء',
  RADIOLOGY_REQUESTED: 'طلب أشعة',
  RADIOLOGY_STARTED: 'بدء تنفيذ طلب أشعة',
  MEDICAL_SERVICE_CREATED: 'إضافة خدمة طبية',
  MEDICAL_SERVICE_UPDATED: 'تعديل خدمة طبية',
  MEDICAL_SERVICES_IMPORTED: 'استيراد خدمات طبية',
  MEDICAL_CATEGORY_CREATED: 'إضافة تصنيف خدمات طبية',
  MEDICAL_ORDER_INVOICED: 'إصدار فاتورة طلب خدمات طبية',
  RADIOLOGY_IN_PROGRESS: 'بدء فحص أشعة',
  RADIOLOGY_RESULT_ADDED: 'إضافة نتيجة أشعة',
  RADIOLOGY_CANCELLED: 'إلغاء طلب أشعة',
  SPECIALTY_CREATED: 'إنشاء تخصص',
  SPECIALTY_UPDATED: 'تعديل تخصص',
  SPECIALTY_ACTIVATED: 'تفعيل تخصص',
  SPECIALTY_DEACTIVATED: 'تعطيل تخصص'
};

export default function AdminAuditPage() {
  const [logs, setLogs] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 30, total: 0, pages: 1 });
  const [actions, setActions] = useState([]);
  const [filters, setFilters] = useState({ action: '', entity: '', user: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState(null);
  const [error, setError] = useState('');

  const loadLogs = useCallback((targetPage = page) => {
    const params = new URLSearchParams({ page: String(targetPage), limit: '30' });
    if (filters.action) params.set('action', filters.action);
    if (filters.entity) params.set('entity', filters.entity);
    if (filters.user) params.set('user', filters.user);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    apiPaginated(`/admin/audit-logs?${params.toString()}`)
      .then(({ data, meta: m }) => {
        setLogs(data);
        if (m) setMeta(m);
      })
      .catch((e) => setError(e.message));
  }, [filters, page]);

  useEffect(() => {
    if (!requireRole('ADMIN')) return;
    api('/admin/audit-logs/actions').then(setActions).catch((e) => setError(e.message));
    loadLogs(1);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const applyFilters = (e) => {
    e.preventDefault();
    setPage(1);
    loadLogs(1);
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>سجل التدقيق</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}

      <form onSubmit={applyFilters} className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>الإجراء</label>
            <select value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value })}>
              <option value="">الكل</option>
              {actions.map((act) => (
                <option key={act} value={act}>{ACTION_LABELS[act] || act}</option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>الكيان</label>
            <input type="text" placeholder="مثال: Visit, User" value={filters.entity} onChange={(e) => setFilters({ ...filters, entity: e.target.value })} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>معرّف المستخدم</label>
            <input type="text" placeholder="ObjectId" value={filters.user} onChange={(e) => setFilters({ ...filters, user: e.target.value })} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>من</label>
            <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>إلى</label>
            <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary">تصفية</button>
        </div>
      </form>

      <div className="card">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #ddd', textAlign: 'right' }}>
                <th style={{ padding: 8 }}>الوقت</th>
                <th style={{ padding: 8 }}>المستخدم</th>
                <th style={{ padding: 8 }}>الإجراء</th>
                <th style={{ padding: 8 }}>الكيان</th>
                <th style={{ padding: 8 }}>المعرّف</th>
                <th style={{ padding: 8 }}>التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: '#666' }}>لا توجد سجلات</td></tr>
              ) : logs.map((log) => (
                <>
                  <tr key={log._id} style={{ borderBottom: '1px solid #eee', textAlign: 'right' }}>
                    <td style={{ padding: 8, fontSize: 13 }}>{new Date(log.createdAt).toLocaleString('ar-EG')}</td>
                    <td style={{ padding: 8 }}>{log.user ? `${log.user.name} (${log.user.role})` : 'غير مسجل'}</td>
                    <td style={{ padding: 8 }}>{ACTION_LABELS[log.action] || log.action}</td>
                    <td style={{ padding: 8 }}>{log.entity}</td>
                    <td style={{ padding: 8, fontSize: 12 }}>{log.entityId || '—'}</td>
                    <td style={{ padding: 8 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setExpandedId(expandedId === log._id ? null : log._id)}>
                        {expandedId === log._id ? 'إخفاء' : 'عرض'}
                      </button>
                    </td>
                  </tr>
                  {expandedId === log._id && (
                    <tr key={`${log._id}-meta`} style={{ backgroundColor: '#f8f9fa' }}>
                      <td colSpan={6} style={{ padding: 10 }}>
                        <pre style={{ direction: 'ltr', textAlign: 'left', fontSize: 12, margin: 0, overflowX: 'auto' }}>
                          {JSON.stringify(log.metadata || {}, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid #eee' }}>
          <span style={{ fontSize: 13, color: '#666' }}>الإجمالي: {meta.total} | صفحة {meta.page} من {meta.pages}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={meta.page <= 1}
              onClick={() => { const next = meta.page - 1; setPage(next); loadLogs(next); }}>السابق</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={meta.page >= meta.pages}
              onClick={() => { const next = meta.page + 1; setPage(next); loadLogs(next); }}>التالي</button>
          </div>
        </div>
      </div>
    </div>
  );
}
