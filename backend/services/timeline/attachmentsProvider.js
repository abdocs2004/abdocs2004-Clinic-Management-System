import PatientAttachment from '../../models/PatientAttachment.js';

const CATEGORY_AR = {
  EXTERNAL_REPORT: 'تقرير خارجي',
  LAB_RESULT: 'نتيجة تحليل',
  IMAGING: 'أشعة',
  PRESCRIPTION: 'وصفة طبية',
  MEDICAL_REPORT: 'تقرير طبي',
  INVOICE: 'فاتورة',
  OTHER: 'أخرى'
};

export const attachmentsProvider = {
  key: 'attachment',
  requires: 'timeline:clinical',
  async fetch(patientId, { limit = 200 } = {}) {
    const list = await PatientAttachment.find({ patient: patientId, removedAt: null })
      .select('category title createdAt')
      .sort({ createdAt: -1 })
      .limit(limit);

    return list.map((a) => ({
      id: String(a._id),
      type: 'attachment',
      at: a.createdAt,
      title: `مرفق — ${CATEGORY_AR[a.category] || 'أخرى'}`,
      summary: a.title,
      status: a.category,
      refs: { attachmentId: String(a._id) }
    }));
  }
};
