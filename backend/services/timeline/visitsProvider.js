import Visit from '../../models/Visit.js';

const STATUS_AR = {
  WAITING: 'في الانتظار',
  CALLED: 'تم النداء',
  IN_CONSULTATION: 'مع الدكتور',
  DOCTOR_COMPLETED: 'انتهى الكشف',
  PHARMACY_PENDING: 'بانتظار الصيدلية',
  PHARMACY_COMPLETED: 'صرف جزئي',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي'
};

export const visitsProvider = {
  key: 'visit',
  requires: 'patients:timeline',
  async fetch(patientId, { limit = 200 } = {}) {
    const visits = await Visit.find({ patient: patientId })
      .select('visitDate status specialty doctor')
      .populate('specialty', 'name')
      .populate('doctor', 'name')
      .sort({ visitDate: -1 })
      .limit(limit);

    return visits.map((v) => ({
      id: String(v._id),
      type: 'visit',
      at: v.visitDate,
      title: `زيارة — ${v.specialty?.name || 'عيادة'}`,
      summary: `${v.doctor?.name ? `د. ${v.doctor.name}` : 'غير محدد'} • ${STATUS_AR[v.status] || v.status}`,
      status: v.status,
      refs: { visitId: String(v._id), specialtyId: v.specialty?._id ? String(v.specialty._id) : null }
    }));
  }
};
