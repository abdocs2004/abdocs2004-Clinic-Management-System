import Prescription from '../../models/Prescription.js';

export const prescriptionsProvider = {
  key: 'prescription',
  requires: 'timeline:clinical',
  async fetch(patientId, { limit = 200 } = {}) {
    const list = await Prescription.find({ patient: patientId })
      .select('diagnosis items status createdAt visit')
      .sort({ createdAt: -1 })
      .limit(limit);

    return list.map((p) => {
      const diag = p.diagnosis ? (p.diagnosis.length > 80 ? `${p.diagnosis.slice(0, 80)}...` : p.diagnosis) : '—';
      const count = Array.isArray(p.items) ? p.items.length : 0;
      return {
        id: String(p._id),
        type: 'prescription',
        at: p.createdAt,
        title: 'روشتة',
        summary: `${diag} • ${count} دواء`,
        status: p.status,
        refs: { prescriptionId: String(p._id), visitId: String(p.visit) }
      };
    });
  }
};
