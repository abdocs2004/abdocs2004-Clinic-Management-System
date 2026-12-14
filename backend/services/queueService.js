import User from '../models/User.js';
import Visit from '../models/Visit.js';
import { startOfDay } from '../utils/clock.js';

export function formatQueueCode(visit) {
  if (!visit || visit.queueNumber === undefined || visit.queueNumber === null) return null;
  if (visit.visitType === 'LAB') return `LAB-${String(visit.queueNumber).padStart(3, '0')}`;
  if (visit.visitType === 'RADIOLOGY') return `RAD-${String(visit.queueNumber).padStart(3, '0')}`;
  const prefix = visit.specialty?.queuePrefix
    || (visit.specialty?.name ? String(visit.specialty.name).trim().charAt(0) : 'ع');
  return `${prefix}-${String(visit.queueNumber).padStart(3, '0')}`;
}

export function withQueueCode(visit) {
  if (!visit) return visit;
  const obj = visit.toObject ? visit.toObject() : { ...visit };
  delete obj.consultationDraft;
  if (obj.id === undefined && obj._id !== undefined) obj.id = String(obj._id);
  obj.queueCode = formatQueueCode(obj);
  return obj;
}

export async function getDoctorsLoad(specialtyId) {
  const filter = { role: 'DOCTOR', active: true };
  if (specialtyId) filter.specialty = specialtyId;

  const doctors = await User.find(filter)
    .select('name specialty room')
    .populate('room', 'name code')
    .sort({ name: 1 });

  if (doctors.length === 0) return [];

  const todayStart = startOfDay();
  const doctorIds = doctors.map((d) => d._id);

  const agg = await Visit.aggregate([
    { $match: { doctor: { $in: doctorIds }, visitDate: { $gte: todayStart } } },
    { $group: { _id: { doctor: '$doctor', status: '$status' }, count: { $sum: 1 } } }
  ]);

  const countsByDoc = new Map();
  for (const row of agg) {
    const docId = String(row._id.doctor);
    if (!countsByDoc.has(docId)) {
      countsByDoc.set(docId, { waiting: 0, called: 0, inConsultation: 0, completedToday: 0 });
    }
    const entry = countsByDoc.get(docId);
    if (row._id.status === 'WAITING') entry.waiting += row.count;
    else if (row._id.status === 'CALLED') entry.called += row.count;
    else if (row._id.status === 'IN_CONSULTATION') entry.inConsultation += row.count;
    else if (row._id.status === 'COMPLETED') entry.completedToday += row.count;
  }

  return doctors.map((d) => {
    const c = countsByDoc.get(String(d._id)) || { waiting: 0, called: 0, inConsultation: 0, completedToday: 0 };
    return {
      id: d._id,
      _id: d._id,
      name: d.name,
      roomName: d.room?.name || null,
      ...c,
      activeLoad: c.waiting + c.called + c.inConsultation
    };
  });
}

export async function pickDoctorForSpecialty(specialtyId) {
  const loads = await getDoctorsLoad(specialtyId);
  if (loads.length === 0) return null;

  loads.sort((a, b) => {
    if (a.activeLoad !== b.activeLoad) return a.activeLoad - b.activeLoad;
    if (a.completedToday !== b.completedToday) return a.completedToday - b.completedToday;
    return String(a.name).localeCompare(String(b.name), 'ar');
  });

  return loads[0];
}
