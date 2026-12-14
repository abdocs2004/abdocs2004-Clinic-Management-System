import { submitDraft } from '../services/medicalOrderService.js';
import Visit, { WALK_IN_TYPES, ACTIVE_QUEUE_STATUSES } from '../models/Visit.js';
import Patient from '../models/Patient.js';
import Prescription from '../models/Prescription.js';
import User from '../models/User.js';
import Specialty from '../models/Specialty.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { nextQueueNumber } from '../utils/serial.js';
import { startOfDay } from '../utils/clock.js';
import { assertOwnsVisit } from '../utils/access.js';
import { parsePagination, buildMeta } from '../utils/pagination.js';
import { withQueueCode, pickDoctorForSpecialty, getDoctorsLoad } from '../services/queueService.js';
import { emitStaffEvent, emitDisplayCall, emitDisplayStateChanged } from '../services/realtimeHub.js';
import Invoice from '../models/Invoice.js';
import { getOrCreateDailyDrawer } from '../services/shiftService.js';
import { getVisitPricing, computeVisitFee } from '../services/visitPricingService.js';
import { createInvoiceForVisit, issueInvoice } from '../services/invoiceService.js';
import { applyPayments, normalizePaymentParts, sumPartsCents } from '../services/paymentService.js';
import { createWalkInOrder } from '../services/medicalOrderService.js';
import { createInvoiceDocument, createPrescriptionDocument } from '../services/documentService.js';

const populate = (query) => query
  .populate('patient', 'serialNumber fullName age gender phone')
  .populate({ path: 'doctor', select: 'name specialty room', populate: { path: 'room', select: 'name code' } })
  .populate('specialty', 'name code queuePrefix uiProfile');

const withWaitTime = (visit) => {
  const value = visit.toObject ? visit.toObject() : visit;
  const anchor = value.calledAt || value.createdAt;
  value.waitingMinutes = anchor ? Math.max(0, Math.round((Date.now() - new Date(anchor).getTime()) / 60000)) : null;
  return value;
};

// Doctors may only act on their own visits - a DOCTOR-authorized route is
// necessary but not sufficient; ownership must be checked too, otherwise an
// Orthopedics doctor could open/complete an Internal Medicine doctor's
// consultation just by guessing the visit id.
const assertOwnedByDoctor = (visit, req) => assertOwnsVisit(visit, req.user);

// تسجيل زيارة: يختار الاستقبال التخصص والدكتور ونوع الزيارة (كشف / إعادة كشف).
// يُحسب السعر من كتالوج الخدمات، ثم تُنشأ الفاتورة وتُسدَّد (نقدي أو محافظ
// إلكترونية، ويمكن تقسيمها) وتُحفظ فاتورة PDF في سجل المريض.
// تسجيل مريض خارجي (تحاليل/أشعة فقط): زيارة بلا تخصص ولا طبيب ثم فاتورة ودفع كامل، فيظهر الطلب للقسم مباشرة
export const createWalkInVisit = asyncHandler(async (req, res) => {
  const { patientId, department, items, payments, priority, receptionistNotes } = req.body;
  const out = await createWalkInOrder({ patientId, department, items, payments, priority, notes: receptionistNotes }, req.user);
  let document = null; let documentWarning = null;
  try { document = await createInvoiceDocument(out.invoice._id, req.user); } catch (err) {
    console.error('Invoice PDF failed:', err.message);
    documentWarning = 'تم التسجيل والدفع، لكن تعذر توليد ملف PDF للفاتورة. يمكن إعادة المحاولة من زر طباعة الفاتورة.';
  }
  emitDisplayStateChanged();
  res.status(201).json({
    success: true,
    data: {
      visit: withQueueCode(out.visit),
      invoice: { _id: out.invoice._id, number: out.invoice.number, total: out.invoice.total, paidTotal: out.invoice.paidTotal, status: out.invoice.status },
      payments: out.payments.map((p) => ({ _id: p._id, number: p.number, method: p.method, walletProvider: p.walletProvider || null, amount: p.amount })),
      documentId: document ? document._id : null,
      documentWarning
    }
  });
});

export const createVisit = asyncHandler(async (req, res) => {
  const {
    patientId, specialtyId, doctorId, priority = false, receptionistNotes = '',
    visitType = 'CONSULTATION', payments = []
  } = req.body;
  if (!patientId || !specialtyId) throw new ApiError(400, 'patientId and specialtyId are required');

  const patient = await Patient.findOne({ _id: patientId, active: true });
  if (!patient) throw new ApiError(404, 'Active patient not found');

  const specialty = await Specialty.findOne({ _id: specialtyId, active: true });
  if (!specialty) throw new ApiError(404, 'Active specialty not found');

  let doctor;
  if (doctorId) {
    doctor = await User.findOne({ _id: doctorId, role: 'DOCTOR', specialty: specialty._id, active: true });
    if (!doctor) throw new ApiError(400, 'الطبيب المحدد غير فعّال أو لا يتبع هذا التخصص');
  } else {
    doctor = await pickDoctorForSpecialty(specialty._id);
    if (!doctor) throw new ApiError(409, `لا يوجد طبيب فعّال مسجّل حاليًا في تخصص ${specialty.name}`);
  }

  const activeVisit = await Visit.exists({ patient: patientId, visitDate: { $gte: startOfDay() }, status: { $in: ACTIVE_QUEUE_STATUSES }, visitType: { $nin: WALK_IN_TYPES } });
  if (activeVisit) throw new ApiError(409, 'This patient already has an active visit in the queue');

  // 1) التسعير وفق قواعد الكتالوج (قبل إنشاء أي شيء)
  const pricing = await getVisitPricing({ patientId, specialtyId: specialty._id, doctorId: doctor._id });
  const isFollowUp = visitType === 'FOLLOW_UP';
  const section = isFollowUp ? pricing.followUp : pricing.consultation;
  if (!section.available) {
    throw new ApiError(409, isFollowUp
      ? 'لا توجد قاعدة إعادة كشف لهذا التخصص في كتالوج الخدمات'
      : 'لا توجد خدمة «كشف» لهذا التخصص في كتالوج الخدمات');
  }
  if (isFollowUp && !pricing.followUp.eligible) {
    throw Object.assign(new ApiError(409, pricing.followUp.reason === 'WINDOW_EXPIRED'
      ? `انتهت مدة إعادة الكشف (${pricing.followUp.windowDays} يومًا)؛ يجب تسجيل كشف جديد ودفع رسومه`
      : 'لا توجد زيارة سابقة لهذا المريض عند هذا الطبيب خلال مدة إعادة الكشف'), { code: 'FOLLOW_UP_NOT_ELIGIBLE' });
  }

  const fee = computeVisitFee({
    price: section.price,
    referralPercent: pricing.discount?.percent || 0,
  });

  // 2) التحقق من الدفع قبل إنشاء الزيارة
  let paymentParts = [];
  if (fee.netCents > 0) {
    await getOrCreateDailyDrawer(req.user); // درج الموظف اليومي (تلقائي)
    paymentParts = normalizePaymentParts(payments);
    if (sumPartsCents(paymentParts) !== fee.netCents) {
      throw new ApiError(400, `يجب أن يساوي مجموع الدفعات المبلغ المطلوب (${fee.net})`);
    }
  }

  // 3) إنشاء الزيارة ثم الفاتورة والدفع (مع التراجع عند الفشل)
  const queueNumber = await nextQueueNumber(specialty._id);
  const visit = await Visit.create({
    patient: patientId,
    specialty: specialty._id,
    doctor: doctor._id,
    priority: Boolean(priority),
    visitType: isFollowUp ? 'FOLLOW_UP' : 'CONSULTATION',
    receptionistNotes,
    queueNumber,
    registeredBy: req.user._id,
    queuedAt: new Date()
  });

  let invoice;
  let paid = [];
  try {
    const created = await createInvoiceForVisit(visit._id, req.user);
    invoice = await issueInvoice(created.invoice._id, req.user);
    if (fee.netCents > 0) {
      const result = await applyPayments(invoice._id, paymentParts, req.user, { requireFull: true });
      paid = result.payments;
      invoice = result.invoice;
    }
    visit.invoice = invoice._id;
    await visit.save();
  } catch (err) {
    if (invoice) await Invoice.deleteOne({ _id: invoice._id, paidTotal: 0 }).catch(() => {});
    await Invoice.deleteMany({ visit: visit._id, paidTotal: 0 }).catch(() => {});
    await Visit.deleteOne({ _id: visit._id }).catch(() => {});
    throw err;
  }

  await audit(req, 'VISIT_CREATED', 'Visit', visit._id, {
    specialty: specialty.name, doctor: doctor.name, priority: visit.priority,
    visitType: visit.visitType, fee: fee.net, invoiceNumber: invoice.number
  });
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(specialty._id), doctorId: String(doctor._id), visitId: String(visit._id), status: visit.status });
  emitDisplayStateChanged();

  // 4) فاتورة PDF في سجل المريض (فشل التوليد لا يُلغي التسجيل)
  let document = null;
  let documentWarning = null;
  try {
    document = await createInvoiceDocument(invoice._id, req.user);
  } catch (err) {
    console.error('Invoice PDF failed:', err.message);
    documentWarning = 'تم التسجيل والدفع، لكن تعذر توليد ملف PDF للفاتورة. يمكن إعادة المحاولة من زر طباعة الفاتورة.';
  }

  res.status(201).json({
    success: true,
    data: {
      visit: withQueueCode(await populate(Visit.findById(visit._id))),
      invoice: { _id: invoice._id, number: invoice.number, total: invoice.total, paidTotal: invoice.paidTotal, status: invoice.status },
      payments: paid.map((p) => ({ _id: p._id, number: p.number, method: p.method, walletProvider: p.walletProvider || null, amount: p.amount })),
      documentId: document ? document._id : null,
      documentWarning
    }
  });
});

// تسعير الزيارة وأهلية إعادة الكشف وخصم التوصية لمريض وتخصص (يعرضه الاستقبال قبل التسجيل)
export const visitPricing = asyncHandler(async (req, res) => {
  const { patientId, specialtyId, doctorId } = req.query;
  if (!patientId || !specialtyId) throw new ApiError(400, 'patientId و specialtyId مطلوبان');
  const [patient, specialty] = await Promise.all([
    Patient.exists({ _id: patientId, active: true }),
    Specialty.exists({ _id: specialtyId, active: true })
  ]);
  if (!patient) throw new ApiError(404, 'Active patient not found');
  if (!specialty) throw new ApiError(404, 'Active specialty not found');
  res.json({ success: true, data: await getVisitPricing({ patientId, specialtyId, doctorId: doctorId || undefined }) });
});

export const doctorsLoad = asyncHandler(async (req, res) => {
  const loads = await getDoctorsLoad(req.query.specialty);
  res.json({ success: true, data: loads });
});

// Queue is partitioned by specialty (section 10). A receptionist can pass
// ?specialty=<id> to see one specialty's queue, or omit it to see
// everything grouped together. A doctor always sees only their own patients
// regardless of the specialty filter.
export const queue = asyncHandler(async (req, res) => {
  const filter = { visitDate: { $gte: startOfDay() }, status: { $in: ACTIVE_QUEUE_STATUSES } };
  if (req.user.role === 'DOCTOR') filter.doctor = req.user._id;
  else if (req.query.specialty) filter.specialty = req.query.specialty;

  const visits = await populate(Visit.find(filter).sort({ priority: -1, queuedAt: 1, queueNumber: 1 }));
  res.json({ success: true, data: visits.map((v) => withQueueCode(withWaitTime(v))) });
});

// Receptionist "today's visits" / "completed visits" views. Optional
// ?status=COMPLETED and/or ?specialty=<id> filter further.
export const listTodayVisits = asyncHandler(async (req, res) => {
  const filter = { visitDate: { $gte: startOfDay() } };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.specialty) filter.specialty = req.query.specialty;
  if (req.user.role === 'DOCTOR') filter.doctor = req.user._id;
  const { hasPagination, page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  if (!hasPagination) {
    const visits = await populate(Visit.find(filter).sort({ createdAt: -1 }));
    return res.json({ success: true, data: visits.map(withQueueCode) });
  }
  const [visits, total] = await Promise.all([
    populate(Visit.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)),
    Visit.countDocuments(filter)
  ]);
  res.json({ success: true, data: visits.map(withQueueCode), meta: buildMeta({ page, limit, total }) });
});

export const callNext = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id).populate({ path: 'doctor', select: 'room', populate: { path: 'room', select: 'name' } });
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);

  const now = new Date();
  const roomName = existing.doctor?.room?.name || '';
  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, visitDate: { $gte: startOfDay() }, status: 'WAITING' },
    { status: 'CALLED', callCount: 1, lastCalledAt: now, calledRoomName: roomName },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'الزيارة لم تعد في حالة الانتظار');
  await audit(req, 'VISIT_CALLED', 'Visit', visit._id);
  const populated = withQueueCode(await populate(Visit.findById(visit._id)));
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayCall(populated, { recall: false });
  res.json({ success: true, data: populated });
});

export const recallVisit = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id).populate({ path: 'doctor', select: 'room', populate: { path: 'room', select: 'name' } });
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);

  const now = new Date();
  const roomName = existing.doctor?.room?.name || '';
  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, visitDate: { $gte: startOfDay() }, status: 'CALLED' },
    { $inc: { callCount: 1 }, lastCalledAt: now, calledRoomName: roomName },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'يمكن إعادة النداء للزيارة المنادى عليها فقط');
  await audit(req, 'VISIT_RECALLED', 'Visit', visit._id, { callCount: visit.callCount });
  const populated = withQueueCode(await populate(Visit.findById(visit._id)));
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayCall(populated, { recall: true });
  res.json({ success: true, data: populated });
});

export const postponeVisit = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id);
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);

  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, visitDate: { $gte: startOfDay() }, status: { $in: ['WAITING', 'CALLED'] } },
    { status: 'WAITING', queuedAt: new Date(), $inc: { postponeCount: 1 } },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'يمكن تأجيل الزيارة في حالة الانتظار أو المنادى عليها فقط');
  await audit(req, 'VISIT_POSTPONED', 'Visit', visit._id, { postponeCount: visit.postponeCount });
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayStateChanged();
  res.json({ success: true, data: withQueueCode(await populate(Visit.findById(visit._id))) });
});

export const reassignVisit = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id);
  if (!existing) throw new ApiError(404, 'Visit not found');

  const targetDoctor = await User.findOne({ _id: req.body.doctorId, role: 'DOCTOR', specialty: existing.specialty, active: true });
  if (!targetDoctor) throw new ApiError(400, 'الطبيب الهدف غير فعّال أو لا يتبع نفس تخصص الزيارة');

  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, visitDate: { $gte: startOfDay() }, status: { $in: ['WAITING', 'CALLED'] } },
    { doctor: targetDoctor._id, status: 'WAITING' },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'يمكن تحويل الزيارة في حالة الانتظار أو المنادى عليها فقط');
  await audit(req, 'VISIT_REASSIGNED', 'Visit', visit._id, {
    fromDoctor: String(existing.doctor),
    toDoctor: String(targetDoctor._id)
  });
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(targetDoctor._id), visitId: String(visit._id), status: visit.status });
  emitDisplayStateChanged();
  res.json({ success: true, data: withQueueCode(await populate(Visit.findById(visit._id))) });
});

export const doctorCallNext = asyncHandler(async (req, res) => {
  const todayStart = startOfDay();
  const alreadyCalled = await populate(Visit.findOne({ doctor: req.user._id, visitDate: { $gte: todayStart }, status: 'CALLED' }));
  if (alreadyCalled) {
    throw new ApiError(409, 'لديك مريض منادى عليه لم يبدأ كشفه بعد', {
      code: 'ALREADY_CALLED',
      details: withQueueCode(alreadyCalled)
    });
  }

  const doctor = await User.findById(req.user._id).populate('room', 'name');
  const roomName = doctor?.room?.name || '';
  let visit;
  try {
    visit = await Visit.findOneAndUpdate(
      { doctor: req.user._id, visitDate: { $gte: todayStart }, status: 'WAITING' },
      { status: 'CALLED', callCount: 1, lastCalledAt: new Date(), calledRoomName: roomName },
      { sort: { priority: -1, queuedAt: 1, queueNumber: 1 }, new: true }
    );
  } catch (err) {
    if (err.code === 11000) {
      const currentCalled = await populate(Visit.findOne({ doctor: req.user._id, status: 'CALLED' }));
      throw new ApiError(409, 'لديك مريض منادى عليه لم يبدأ كشفه بعد', {
        code: 'ALREADY_CALLED',
        details: withQueueCode(currentCalled)
      });
    }
    throw err;
  }
  if (!visit) throw new ApiError(404, 'لا يوجد مرضى في الانتظار');
  await audit(req, 'VISIT_CALLED', 'Visit', visit._id);
  const populated = withQueueCode(await populate(Visit.findById(visit._id)));
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayCall(populated, { recall: false });
  res.json({ success: true, data: populated });
});

// Mark / unmark a patient as urgent without disturbing anyone else's queue
// position. Only allowed while the visit is still waiting to be seen.
export const setUrgent = asyncHandler(async (req, res) => {
  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, status: { $in: ['WAITING', 'CALLED'] } },
    { priority: Boolean(req.body.priority) },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'Priority can only change while a visit is waiting or called');
  await audit(req, visit.priority ? 'VISIT_MARKED_URGENT' : 'VISIT_UNMARKED_URGENT', 'Visit', visit._id);
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  res.json({ success: true, data: await populate(Visit.findById(visit._id)) });
});

export const cancelVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, status: { $in: ['WAITING', 'CALLED'] }, visitType: { $nin: WALK_IN_TYPES } },
    { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: req.body.reason || '', $unset: { consultationDraft: 1, consultationDraftUpdatedAt: 1 } },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'Only a waiting or called visit can be cancelled (زيارات التحاليل/الأشعة المدفوعة تُلغى من خلال استرداد الفاتورة)');
  await audit(req, 'VISIT_CANCELLED', 'Visit', visit._id, { reason: visit.cancelReason });
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayStateChanged();
  res.json({ success: true, data: await populate(Visit.findById(visit._id)) });
});

export const startConsultation = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id);
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);

  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, status: { $in: ['CALLED', 'WAITING'] } },
    { status: 'IN_CONSULTATION', consultationStartedAt: new Date() },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'Visit cannot be started from its current state');
  await audit(req, 'CONSULTATION_STARTED', 'Visit', visit._id);
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  emitDisplayStateChanged();
  res.json({ success: true, data: await populate(Visit.findById(visit._id)) });
});

export const visitDetails = asyncHandler(async (req, res) => {
  const visit = await populate(Visit.findById(req.params.id));
  if (!visit) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(visit, req);

  if (req.user.role === 'RECEPTIONIST') {
    return res.json({ success: true, data: { visit: withQueueCode(visit) } });
  }

  const prescription = await Prescription.findOne({ visit: visit._id });
  if (req.user.role === 'PHARMACIST') {
    return res.json({ success: true, data: { visit: withQueueCode(visit), prescription } });
  }

  const history = await Visit.find({ patient: visit.patient._id, _id: { $ne: visit._id } })
    .sort({ visitDate: -1 }).populate('doctor', 'name').populate('specialty', 'name code');
  res.json({ success: true, data: { visit: withQueueCode(visit), history, prescription } });
});

export const completeConsultation = asyncHandler(async (req, res) => {
  const existing = await Visit.findById(req.params.id);
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);

  const { diagnosis, treatment, medicalNotes, nextVisitDate, items = [] } = req.body;
  if (!diagnosis) throw new ApiError(400, 'Diagnosis is required');
  if (!Array.isArray(items)) throw new ApiError(400, 'items must be an array');
  if (items.some((item) => !item.medication || !item.dosage || !item.frequency || !item.duration)) {
    throw new ApiError(400, 'Each medication requires a name, dosage, frequency and duration');
  }

  const hasMedication = items.length > 0;
  const now = new Date();
  const nextStatus = hasMedication ? 'PHARMACY_PENDING' : 'COMPLETED';

  const visit = await Visit.findOneAndUpdate(
    { _id: req.params.id, status: 'IN_CONSULTATION' },
    {
      status: nextStatus,
      doctorCompletedAt: now,
      ...(hasMedication ? {} : { completedAt: now }),
      $unset: { consultationDraft: 1, consultationDraftUpdatedAt: 1 }
    },
    { new: true }
  );
  if (!visit) throw new ApiError(409, 'Consultation cannot be completed from its current state');

  let prescription = null;
  if (hasMedication) {
    prescription = await Prescription.create({
      visit: visit._id, patient: visit.patient, doctor: req.user._id,
      diagnosis, treatment, medicalNotes, nextVisitDate, items
    });
    await audit(req, 'PRESCRIPTION_CREATED', 'Prescription', prescription._id, { itemCount: items.length });
    // وصفة PDF تصل للاستقبال وتُحفظ في سجل المريض (فشل التوليد لا يمنع إنهاء الكشف)
    try {
      await createPrescriptionDocument(prescription._id, req.user);
    } catch (err) {
      console.error('Prescription PDF failed:', err.message);
    }
  }
  // اعتماد الكشف يرسل طلبات المعمل/الأشعة المحفوظة إلى الاستقبال بحالة «بانتظار الدفع» (مرة واحدة فقط)
  let medicalOrder = null;
  let ordersWarning;
  try {
    medicalOrder = await submitDraft(visit._id, req.user);
  } catch (err) {
    console.error('Medical order submit failed:', err.message);
    ordersWarning = 'تم اعتماد الكشف لكن تعذّر إرسال طلبات الخدمات الطبية؛ ستُرسل تلقائيًا عند فتح الاستقبال لقائمة الانتظار';
  }
  await audit(req, 'CONSULTATION_COMPLETED', 'Visit', visit._id, { hasMedication });
  emitStaffEvent({ type: 'queue.changed', specialtyId: String(visit.specialty), doctorId: String(visit.doctor), visitId: String(visit._id), status: visit.status });
  if (hasMedication) emitStaffEvent({ type: 'prescription.changed', visitId: String(visit._id), status: 'PENDING' });
  emitDisplayStateChanged();

  res.json({ success: true, data: { visit, prescription, medicalOrderId: medicalOrder?._id, ordersWarning } });
});

// Receptionist dashboard (section 11) and role-aware summary for the
// doctor and pharmacist dashboards, served from a single endpoint based on
// the caller's role so the frontend can hit GET /api/v1/dashboard everywhere.
export const dashboard = asyncHandler(async (req, res) => {
  const range = { visitDate: { $gte: startOfDay() } };
  const ownFilter = req.user.role === 'DOCTOR' ? { doctor: req.user._id } : {};
  const scoped = { ...range, ...ownFilter };

  const [totalToday, waiting, called, currentCount, urgent, doctorCompleted, pharmacyPending, pharmacyCompleted, completed, cancelled] = await Promise.all([
    Visit.countDocuments(scoped),
    Visit.countDocuments({ ...scoped, status: 'WAITING' }),
    Visit.countDocuments({ ...scoped, status: 'CALLED' }),
    // A count, not a single findOne: with specialty-based parallel queues,
    // several doctors can each have a patient IN_CONSULTATION at the same
    // moment, so "current patient" must not collapse to one record.
    Visit.countDocuments({ ...scoped, status: 'IN_CONSULTATION' }),
    Visit.countDocuments({ ...scoped, status: { $in: ACTIVE_QUEUE_STATUSES }, priority: true }),
    Visit.countDocuments({ ...scoped, status: 'DOCTOR_COMPLETED' }),
    Visit.countDocuments({ ...scoped, status: 'PHARMACY_PENDING' }),
    Visit.countDocuments({ ...scoped, status: 'PHARMACY_COMPLETED' }),
    Visit.countDocuments({ ...scoped, status: 'COMPLETED' }),
    Visit.countDocuments({ ...scoped, status: 'CANCELLED' })
  ]);

  const base = {
    totalToday, waiting, called, urgent, doctorCompleted, pharmacyPending, pharmacyCompleted, completed, cancelled,
    currentPatients: currentCount
  };

  if (req.user.role === 'PHARMACIST') {
    const [pendingPrescriptions, completedTodayPrescriptions] = await Promise.all([
      Prescription.countDocuments({ status: { $ne: 'COMPLETED' } }),
      Prescription.countDocuments({ status: 'COMPLETED', updatedAt: { $gte: startOfDay() } })
    ]);
    return res.json({ success: true, data: { ...base, pendingPrescriptions, completedTodayPrescriptions } });
  }

  res.json({ success: true, data: base });
});

export const saveConsultationDraft = asyncHandler(async (req, res) => {
  if (Buffer.byteLength(JSON.stringify(req.body || {}), 'utf8') > 20 * 1024) {
    throw new ApiError(413, 'حجم مسودة الكشف يتجاوز الحد المسموح (20 KB)');
  }
  const existing = await Visit.findById(req.params.id);
  if (!existing) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(existing, req);
  if (existing.status !== 'IN_CONSULTATION') {
    throw new ApiError(409, 'يمكن حفظ المسودة أثناء الكشف فقط');
  }
  existing.consultationDraft = req.body;
  existing.consultationDraftUpdatedAt = new Date();
  await existing.save();
  res.json({ success: true, data: { updatedAt: existing.consultationDraftUpdatedAt } });
});

export const getConsultationDraft = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.id).select('+consultationDraft');
  if (!visit) throw new ApiError(404, 'Visit not found');
  assertOwnedByDoctor(visit, req);
  res.json({ success: true, data: { draft: visit.consultationDraft || null, updatedAt: visit.consultationDraftUpdatedAt || null } });
});
