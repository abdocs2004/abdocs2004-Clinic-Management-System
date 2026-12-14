import ToothEntry from '../../models/ToothEntry.js';

export const dentalProvider = {
  key: 'dental',
  requires: 'timeline:clinical',
  async fetch(patientId) {
    const entries = await ToothEntry.find({ patient: patientId, isActive: true })
      .populate('doctor', 'name')
      .sort({ createdAt: -1 })
      .lean();

    return entries.map((e) => {
      const label = e.procedureName || 'شكوى';
      const title = e.scope === 'MOUTH' ? `الفم كله — ${label}` : `السن ${e.fdi} — ${label}`;
      const parts = [];
      if (e.surfaces && e.surfaces.length > 0) parts.push(`الأسطح: ${e.surfaces.join('-')}`);
      if (e.complaint) parts.push(e.complaint.slice(0, 80));
      if (e.procedureName) {
        if (e.sessionNo > 1) parts.push(`الجلسة ${e.sessionNo}`);
        if (e.needsMoreSessions && !e.abandonedAt) parts.push('تحتاج جلسات أخرى');
      }
      return {
        id: String(e._id),
        type: 'dental',
        at: e.createdAt,
        title,
        summary: parts.join(' • '),
        actorName: e.doctor?.name || '',
        refs: { visitId: String(e.visit), ...(e.fdi ? { fdi: e.fdi } : {}) },
      };
    });
  },
};
