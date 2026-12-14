import User, { USER_ROLES } from '../models/User.js';
import Patient from '../models/Patient.js';
import Visit from '../models/Visit.js';
import Prescription from '../models/Prescription.js';
import RadiologyRequest from '../models/RadiologyRequest.js';
import Specialty from '../models/Specialty.js';
import Room from '../models/Room.js';
import { publicUser } from '../utils/sanitize.js';
import { resolveDateRange } from '../utils/dateRange.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { startOfDay } from '../utils/clock.js';
import { parsePagination } from '../utils/pagination.js';
import { listAuditLogs, distinctActions } from '../services/auditService.js';
import { listStuckVisits, forceCloseVisit } from '../services/visitService.js';

// ---------------------------------------------------------------------------
// Overview dashboard: fixed "right now" + "today" snapshot of the whole
// center. Date-range analytics live in the dedicated endpoints below.
// ---------------------------------------------------------------------------
export const dashboard = asyncHandler(async (req, res) => {
  const range = { visitDate: { $gte: startOfDay() } };
  const [
    totalPatients, totalVisits, todaysPatients, todaysVisits, waiting, completed, cancelled, urgent,
    totalDoctors, activeDoctors, totalSpecialties, totalPrescriptions, totalRadiologyRequests
  ] = await Promise.all([
    Patient.countDocuments({ active: true }),
    Visit.countDocuments(),
    Visit.distinct('patient', range).then((ids) => ids.length),
    Visit.countDocuments(range),
    Visit.countDocuments({ ...range, status: { $in: ['WAITING', 'CALLED'] } }),
    Visit.countDocuments({ ...range, status: 'COMPLETED' }),
    Visit.countDocuments({ ...range, status: 'CANCELLED' }),
    Visit.countDocuments({ ...range, priority: true }),
    User.countDocuments({ role: 'DOCTOR' }),
    User.countDocuments({ role: 'DOCTOR', active: true }),
    Specialty.countDocuments({ active: true }),
    Prescription.countDocuments(),
    RadiologyRequest.countDocuments()
  ]);

  res.json({
    success: true,
    data: {
      totalPatients, totalVisits, todaysPatients, todaysVisits, waiting, completed, cancelled, urgent,
      totalDoctors, activeDoctors, totalSpecialties, totalPrescriptions, totalRadiologyRequests
    }
  });
});

// Lightweight combined snapshot for the generic `/api/v1/admin/analytics`
// endpoint; the dedicated endpoints below give full per-category detail.
export const analyticsOverview = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const range = { visitDate: { $gte: start, $lte: end } };
  const [visits, newPatients, prescriptions, radiologyRequests] = await Promise.all([
    Visit.countDocuments(range),
    Patient.countDocuments({ createdAt: { $gte: start, $lte: end } }),
    Prescription.countDocuments({ createdAt: { $gte: start, $lte: end } }),
    RadiologyRequest.countDocuments({ requestedAt: { $gte: start, $lte: end } })
  ]);
  res.json({ success: true, data: { range: { start, end }, visits, newPatients, prescriptions, radiologyRequests } });
});

export const patientAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const todayStart = startOfDay();
  const startOfWeek = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
  const startOfMonth = startOfDay(new Date(todayStart.getFullYear(), todayStart.getMonth(), 1));

  const [totalPatients, newToday, newThisWeek, newThisMonth, urgentInRange, completedInRange, perSpecialty, perDoctor, returning] = await Promise.all([
    Patient.countDocuments({ active: true }),
    Patient.countDocuments({ createdAt: { $gte: todayStart } }),
    Patient.countDocuments({ createdAt: { $gte: startOfWeek } }),
    Patient.countDocuments({ createdAt: { $gte: startOfMonth } }),
    Visit.countDocuments({ visitDate: { $gte: start, $lte: end }, priority: true }),
    Visit.countDocuments({ visitDate: { $gte: start, $lte: end }, status: 'COMPLETED' }),
    Visit.aggregate([
      { $match: { visitDate: { $gte: start, $lte: end } } },
      { $group: { _id: '$specialty', patients: { $addToSet: '$patient' } } },
      { $lookup: { from: 'specialties', localField: '_id', foreignField: '_id', as: 'specialty' } },
      { $unwind: '$specialty' },
      { $project: { _id: 0, specialty: '$specialty.name', patients: { $size: '$patients' } } },
      { $sort: { patients: -1 } }
    ]),
    Visit.aggregate([
      { $match: { visitDate: { $gte: start, $lte: end } } },
      { $group: { _id: '$doctor', patients: { $addToSet: '$patient' } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'doctor' } },
      { $unwind: '$doctor' },
      { $project: { _id: 0, doctor: '$doctor.name', patients: { $size: '$patients' } } },
      { $sort: { patients: -1 } }
    ]),
    Visit.aggregate([
      { $match: { visitDate: { $gte: start, $lte: end } } },
      { $group: { _id: '$patient', visitCount: { $sum: 1 } } },
      { $match: { visitCount: { $gt: 1 } } },
      { $count: 'returningPatients' }
    ])
  ]);

  res.json({
    success: true,
    data: {
      range: { start, end },
      totalPatients, newToday, newThisWeek, newThisMonth,
      returningPatients: returning[0]?.returningPatients || 0,
      urgentInRange, completedInRange, perSpecialty, perDoctor
    }
  });
});

export const visitAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const match = { visitDate: { $gte: start, $lte: end } };

  const [totals, byStatus, bySpecialty, byDoctor, perDay] = await Promise.all([
    Visit.countDocuments(match),
    Visit.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Visit.aggregate([
      { $match: match },
      { $group: { _id: '$specialty', count: { $sum: 1 } } },
      { $lookup: { from: 'specialties', localField: '_id', foreignField: '_id', as: 'specialty' } },
      { $unwind: '$specialty' },
      { $project: { _id: 0, specialty: '$specialty.name', count: 1 } },
      { $sort: { count: -1 } }
    ]),
    Visit.aggregate([
      { $match: match },
      { $group: { _id: '$doctor', count: { $sum: 1 } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'doctor' } },
      { $unwind: '$doctor' },
      { $project: { _id: 0, doctor: '$doctor.name', count: 1 } },
      { $sort: { count: -1 } }
    ]),
    Visit.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$visitDate' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, date: '$_id', count: 1 } }
    ])
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((item) => [item._id, item.count]));
  res.json({ success: true, data: { range: { start, end }, totalVisits: totals, byStatus: statusCounts, bySpecialty, byDoctor, perDay } });
});

export const doctorAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const doctors = await User.find({ role: 'DOCTOR' }).populate('specialty', 'name code').sort({ name: 1 });

  const stats = await Promise.all(doctors.map(async (doctor) => {
    const [visitsInRange, todaysVisits, waiting, completedInRange] = await Promise.all([
      Visit.countDocuments({ doctor: doctor._id, visitDate: { $gte: start, $lte: end } }),
      Visit.countDocuments({ doctor: doctor._id, visitDate: { $gte: startOfDay() } }),
      Visit.countDocuments({ doctor: doctor._id, status: { $in: ['WAITING', 'CALLED'] } }),
      Visit.countDocuments({ doctor: doctor._id, visitDate: { $gte: start, $lte: end }, status: 'COMPLETED' })
    ]);
    return {
      id: doctor._id, name: doctor.name, specialty: doctor.specialty?.name || null, active: doctor.active,
      visitsInRange, todaysVisits, waiting, completedInRange
    };
  }));

  res.json({
    success: true,
    data: {
      range: { start, end },
      totalDoctors: doctors.length,
      activeDoctors: doctors.filter((doctor) => doctor.active).length,
      doctors: stats
    }
  });
});

export const specialtyAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const specialties = await Specialty.find().sort({ name: 1 });

  const stats = await Promise.all(specialties.map(async (specialty) => {
    const [totalPatients, totalVisits, todaysVisits, waiting, completedInRange, urgentInRange, radiologyRequests, doctor] = await Promise.all([
      Visit.distinct('patient', { specialty: specialty._id }).then((ids) => ids.length),
      Visit.countDocuments({ specialty: specialty._id, visitDate: { $gte: start, $lte: end } }),
      Visit.countDocuments({ specialty: specialty._id, visitDate: { $gte: startOfDay() } }),
      Visit.countDocuments({ specialty: specialty._id, status: { $in: ['WAITING', 'CALLED'] } }),
      Visit.countDocuments({ specialty: specialty._id, visitDate: { $gte: start, $lte: end }, status: 'COMPLETED' }),
      Visit.countDocuments({ specialty: specialty._id, visitDate: { $gte: start, $lte: end }, priority: true }),
      RadiologyRequest.countDocuments({ specialty: specialty._id }),
      User.findOne({ role: 'DOCTOR', specialty: specialty._id, active: true }).select('name')
    ]);
    return {
      id: specialty._id, name: specialty.name, code: specialty.code, active: specialty.active,
      assignedDoctor: doctor?.name || null,
      totalPatients, totalVisits, todaysVisits, waiting, completedInRange, urgentInRange, radiologyRequests
    };
  }));

  res.json({ success: true, data: { range: { start, end }, specialties: stats } });
});

export const radiologyAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const match = { requestedAt: { $gte: start, $lte: end } };

  const [byStatus, bySpecialty, byDoctor, byExamType, urgent, total] = await Promise.all([
    RadiologyRequest.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    RadiologyRequest.aggregate([
      { $match: match },
      { $group: { _id: '$specialty', count: { $sum: 1 } } },
      { $lookup: { from: 'specialties', localField: '_id', foreignField: '_id', as: 'specialty' } },
      { $unwind: '$specialty' },
      { $project: { _id: 0, specialty: '$specialty.name', count: 1 } },
      { $sort: { count: -1 } }
    ]),
    RadiologyRequest.aggregate([
      { $match: match },
      { $group: { _id: '$doctor', count: { $sum: 1 } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'doctor' } },
      { $unwind: '$doctor' },
      { $project: { _id: 0, doctor: '$doctor.name', count: 1 } },
      { $sort: { count: -1 } }
    ]),
    RadiologyRequest.aggregate([
      { $match: match },
      { $group: { _id: '$examType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
      { $project: { _id: 0, examType: '$_id', count: 1 } }
    ]),
    RadiologyRequest.countDocuments({ ...match, priority: true, status: { $in: ['PAID', 'IN_PROGRESS'] } }),
    RadiologyRequest.countDocuments(match)
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((item) => [item._id, item.count]));
  res.json({ success: true, data: { range: { start, end }, total, urgent, byStatus: statusCounts, bySpecialty, byDoctor, mostRequestedExamTypes: byExamType } });
});

export const pharmacyAnalytics = asyncHandler(async (req, res) => {
  const { start, end } = resolveDateRange(req.query);
  const match = { createdAt: { $gte: start, $lte: end } };

  const [total, pending, dispensed, byDoctor, topMedications] = await Promise.all([
    Prescription.countDocuments(match),
    Prescription.countDocuments({ ...match, status: { $ne: 'COMPLETED' } }),
    Prescription.countDocuments({ ...match, status: 'COMPLETED' }),
    Prescription.aggregate([
      { $match: match },
      { $group: { _id: '$doctor', count: { $sum: 1 } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'doctor' } },
      { $unwind: '$doctor' },
      { $project: { _id: 0, doctor: '$doctor.name', count: 1 } },
      { $sort: { count: -1 } }
    ]),
    Prescription.aggregate([
      { $match: match },
      { $unwind: '$items' },
      { $group: { _id: '$items.medication', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
      { $project: { _id: 0, medication: '$_id', count: 1 } }
    ])
  ]);

  res.json({ success: true, data: { range: { start, end }, total, pending, dispensed, byDoctor, mostPrescribedMedications: topMedications } });
});

// ---------------------------------------------------------------------------
// Doctor management. A "doctor" is a User with role=DOCTOR and a specialty -
// there is no separate Doctor collection (see README for the reasoning).
// ---------------------------------------------------------------------------
export const listDoctors = asyncHandler(async (req, res) => {
  const filter = { role: 'DOCTOR' };
  if (req.query.specialty) filter.specialty = req.query.specialty;
  if (req.query.active) filter.active = req.query.active === 'true';
  const doctors = await User.find(filter).populate('specialty', 'name code').populate('room', 'name code').sort({ name: 1 });
  res.json({ success: true, data: doctors.map(publicUser) });
});

export const getDoctor = asyncHandler(async (req, res) => {
  const doctor = await User.findOne({ _id: req.params.id, role: 'DOCTOR' }).populate('specialty', 'name code').populate('room', 'name code');
  if (!doctor) throw new ApiError(404, 'Doctor not found');
  const [totalVisits, todaysVisits, waiting] = await Promise.all([
    Visit.countDocuments({ doctor: doctor._id }),
    Visit.countDocuments({ doctor: doctor._id, visitDate: { $gte: startOfDay() } }),
    Visit.countDocuments({ doctor: doctor._id, status: { $in: ['WAITING', 'CALLED'] } })
  ]);
  res.json({ success: true, data: { ...publicUser(doctor), totalVisits, todaysVisits, waiting } });
});

export const createDoctor = asyncHandler(async (req, res) => {
  const { name, email, password, specialty, roomId, referralDiscountPercent } = req.body;
  if (!name || !email || !password || !specialty) throw new ApiError(400, 'Name, email, password and specialty are required');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');

  const [existingUser, specialtyDoc, roomDoc] = await Promise.all([
    User.findOne({ email: email.toLowerCase() }),
    Specialty.findById(specialty),
    roomId ? Room.findOne({ _id: roomId, active: true }) : Promise.resolve(null)
  ]);
  if (existingUser) throw new ApiError(409, 'A user with this email already exists');
  if (!specialtyDoc) throw new ApiError(400, 'Specialty not found');
  if (roomId && !roomDoc) throw new ApiError(400, 'الغرفة غير موجودة أو غير فعّالة');

  const doctor = await User.create({ name, email, password, role: 'DOCTOR', specialty, ...(referralDiscountPercent !== undefined ? { referralDiscountPercent } : {}), ...(roomDoc ? { room: roomDoc._id } : {}) });
  await audit(req, 'DOCTOR_CREATED', 'User', doctor._id, { specialty: specialtyDoc.name });
  if (roomDoc) await audit(req, 'DOCTOR_ROOM_ASSIGNED', 'User', doctor._id, { roomId: String(roomDoc._id) });
  res.status(201).json({ success: true, data: publicUser(await doctor.populate([{ path: 'specialty', select: 'name code' }, { path: 'room', select: 'name code' }])) });
});

export const updateDoctor = asyncHandler(async (req, res) => {
  const { name, email, specialty, roomId, referralDiscountPercent } = req.body;
  const doctor = await User.findOne({ _id: req.params.id, role: 'DOCTOR' });
  if (!doctor) throw new ApiError(404, 'Doctor not found');

  if (email && email.toLowerCase() !== doctor.email) {
    const duplicate = await User.findOne({ email: email.toLowerCase(), _id: { $ne: doctor._id } });
    if (duplicate) throw new ApiError(409, 'A user with this email already exists');
    doctor.email = email.toLowerCase();
  }
  if (specialty) {
    const specialtyDoc = await Specialty.findById(specialty);
    if (!specialtyDoc) throw new ApiError(400, 'Specialty not found');
    doctor.specialty = specialty;
  }
  let roomChanged = false;
  if (roomId !== undefined) {
    if (roomId === null || roomId === '') {
      doctor.room = undefined;
      roomChanged = true;
    } else {
      const roomDoc = await Room.findOne({ _id: roomId, active: true });
      if (!roomDoc) throw new ApiError(400, 'الغرفة غير موجودة أو غير فعّالة');
      doctor.room = roomDoc._id;
      roomChanged = true;
    }
  }
  if (name) doctor.name = name;
  if (referralDiscountPercent !== undefined) doctor.referralDiscountPercent = referralDiscountPercent;

  await doctor.save();
  await audit(req, 'DOCTOR_UPDATED', 'User', doctor._id, { fields: Object.keys(req.body) });
  if (roomChanged) await audit(req, 'DOCTOR_ROOM_ASSIGNED', 'User', doctor._id, { roomId: doctor.room ? String(doctor.room) : null });
  res.json({ success: true, data: publicUser(await doctor.populate([{ path: 'specialty', select: 'name code' }, { path: 'room', select: 'name code' }])) });
});

export const setDoctorStatus = asyncHandler(async (req, res) => {
  const doctor = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'DOCTOR' },
    { active: Boolean(req.body.active) },
    { new: true }
  ).populate('specialty', 'name code');
  if (!doctor) throw new ApiError(404, 'Doctor not found');
  await audit(req, doctor.active ? 'DOCTOR_ACTIVATED' : 'DOCTOR_DEACTIVATED', 'User', doctor._id);
  res.json({ success: true, data: publicUser(doctor) });
});

export const resetDoctorPassword = asyncHandler(async (req, res) => {
  const { password } = req.body;
  if (!password || password.length < 8) throw new ApiError(400, 'A new password of at least 8 characters is required');
  const doctor = await User.findOne({ _id: req.params.id, role: 'DOCTOR' });
  if (!doctor) throw new ApiError(404, 'Doctor not found');
  doctor.password = password;
  doctor.passwordChangedAt = new Date();
  await doctor.save();
  await audit(req, 'PASSWORD_RESET', 'User', doctor._id, { targetRole: 'DOCTOR' });
  res.json({ success: true, data: publicUser(doctor) });
});

// Historical visits must never be silently orphaned or destroyed (section
// 20/22), so a doctor with any visit record can only be deactivated, never
// deleted. Only a doctor who has never seen a patient can be hard-deleted.
export const deleteDoctor = asyncHandler(async (req, res) => {
  const doctor = await User.findOne({ _id: req.params.id, role: 'DOCTOR' });
  if (!doctor) throw new ApiError(404, 'Doctor not found');

  const hasHistory = await Visit.exists({ doctor: doctor._id });
  if (hasHistory) {
    throw new ApiError(409, 'This doctor has historical visits and cannot be deleted - deactivate the account instead');
  }

  await doctor.deleteOne();
  await audit(req, 'DOCTOR_DELETED', 'User', req.params.id);
  res.json({ success: true, data: { id: req.params.id } });
});

export const getAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const { logs, meta } = await listAuditLogs(req.query, { page, limit, skip });
  res.json({ success: true, data: logs, meta });
});

export const getAuditActions = asyncHandler(async (req, res) => {
  const actions = await distinctActions();
  res.json({ success: true, data: actions });
});

export const getStuckVisits = asyncHandler(async (req, res) => {
  const visits = await listStuckVisits();
  res.json({ success: true, data: visits });
});

export const forceCloseStuckVisit = asyncHandler(async (req, res) => {
  const visit = await forceCloseVisit(req.params.id, req.body.reason, req);
  res.json({ success: true, data: visit });
});