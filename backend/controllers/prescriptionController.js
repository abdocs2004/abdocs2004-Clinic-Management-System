import Prescription from '../models/Prescription.js';
import Visit from '../models/Visit.js';
import Patient from '../models/Patient.js';
import { safeSearchRegex } from '../utils/regex.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { assertTreatingDoctor } from '../utils/access.js';
import { parsePagination, buildMeta } from '../utils/pagination.js';
import { emitStaffEvent } from '../services/realtimeHub.js';

const details = (query) => query
  .populate('patient', 'serialNumber fullName age gender dateOfBirth')
  .populate({ path: 'doctor', select: 'name specialty', populate: { path: 'specialty', select: 'name code' } })
  .populate({ path: 'visit', select: 'visitDate queueNumber status specialty', populate: { path: 'specialty', select: 'name code' } });

export const pending = asyncHandler(async (req, res) => {
  const filter = { status: { $ne: 'COMPLETED' } };
  if (req.user.role === 'DOCTOR') filter.doctor = req.user._id;
  const { hasPagination, page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  if (!hasPagination) {
    return res.json({ success: true, data: await details(Prescription.find(filter).sort({ createdAt: 1 })) });
  }
  const [items, total] = await Promise.all([
    details(Prescription.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit)),
    Prescription.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, meta: buildMeta({ page, limit, total }) });
});

// Pharmacist search: by full name or patient serial number only (section 10).
export const searchPatients = asyncHandler(async (req, res) => {
  const regex = safeSearchRegex(req.query.q || '');
  const patients = await Patient.find({ active: true, $or: [{ fullName: regex }, { serialNumber: regex }] })
    .limit(30).select('serialNumber fullName age gender dateOfBirth');
  res.json({ success: true, data: patients });
});

// All prescriptions for a given patient, most recent first - lets the
// pharmacist pull up a patient by name/serial and see what's pending.
export const prescriptionsForPatient = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.patientId, req.user);
  const prescriptions = await details(Prescription.find({ patient: req.params.patientId }).sort({ createdAt: -1 }));
  res.json({ success: true, data: prescriptions });
});

export const getPrescription = asyncHandler(async (req, res) => {
  const prescription = await details(Prescription.findById(req.params.id));
  if (!prescription) throw new ApiError(404, 'Prescription not found');
  if (req.user.role === 'DOCTOR' && String(prescription.doctor?._id || prescription.doctor) !== String(req.user._id)) {
    throw new ApiError(403, 'هذه الروشتة تخص طبيبًا آخر');
  }
  res.json({ success: true, data: prescription });
});

export const dispense = asyncHandler(async (req, res) => {
  const prescription = await Prescription.findById(req.params.id);
  if (!prescription) throw new ApiError(404, 'Prescription not found');
  if (prescription.status === 'COMPLETED') throw new ApiError(409, 'Prescription is already completed');

  // A prescription can only exist once the doctor has completed the
  // consultation (see visitController.completeConsultation), but this guard
  // makes the business rule explicit at the point of dispensing too
  // (section 22: "cannot be dispensed before the doctor completes the
  // consultation").
  const visit = await Visit.findById(prescription.visit);
  if (!visit || !['PHARMACY_PENDING', 'PHARMACY_COMPLETED'].includes(visit.status)) {
    throw new ApiError(409, 'This prescription is not ready to be dispensed');
  }

  const requestedIds = Array.isArray(req.body.itemIds) ? req.body.itemIds.map(String) : null;
  const idsToDispense = requestedIds ?? prescription.items.map((item) => String(item._id));
  prescription.items.forEach((item) => {
    if (idsToDispense.includes(String(item._id))) { item.dispensed = true; item.dispensedAt = new Date(); }
  });
  if (typeof req.body.pharmacyNotes === 'string') prescription.pharmacyNotes = req.body.pharmacyNotes;

  const allDispensed = prescription.items.every((item) => item.dispensed);
  prescription.status = allDispensed ? 'COMPLETED' : 'PARTIALLY_DISPENSED';
  if (allDispensed) prescription.dispensedAt = new Date();
  await prescription.save();

  await Visit.findByIdAndUpdate(prescription.visit, {
    status: allDispensed ? 'COMPLETED' : 'PHARMACY_COMPLETED',
    ...(allDispensed ? { completedAt: new Date(), pharmacyCompletedAt: new Date() } : { pharmacyCompletedAt: new Date() })
  });

  await audit(req, 'MEDICATION_DISPENSED', 'Prescription', prescription._id, { complete: allDispensed, itemIds: idsToDispense });
  emitStaffEvent({ type: 'prescription.changed', visitId: String(prescription.visit), status: prescription.status });
  res.json({ success: true, data: await details(Prescription.findById(prescription._id)) });
});
