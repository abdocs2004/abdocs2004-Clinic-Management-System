import RadiologyRequest from '../../models/RadiologyRequest.js';

const STATUS_AR = {
  PENDING_PAYMENT: 'بانتظار الدفع',
  PAID: 'مدفوع — بانتظار التنفيذ',
  IN_PROGRESS: 'جاري التصوير',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي'
};

export const radiologyProvider = {
  key: 'radiology',
  requires: 'timeline:clinical',
  async fetch(patientId, { limit = 200 } = {}) {
    const list = await RadiologyRequest.find({ patient: patientId })
      .select('examType serviceName bodyPart status requestedAt createdAt visit')
      .sort({ requestedAt: -1 })
      .limit(limit);

    return list.map((r) => ({
      id: String(r._id),
      type: 'radiology',
      at: r.requestedAt || r.createdAt,
      title: `أشعة — ${r.serviceName || r.examType}`,
      summary: `${r.bodyPart ? `${r.bodyPart} • ` : ''}${STATUS_AR[r.status] || r.status}`,
      status: r.status,
      refs: { radiologyId: String(r._id), visitId: String(r.visit) }
    }));
  }
};
