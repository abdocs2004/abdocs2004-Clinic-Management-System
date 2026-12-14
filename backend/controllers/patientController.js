import Patient from '../models/Patient.js';
import Visit from '../models/Visit.js';
import User from '../models/User.js';
import Prescription from '../models/Prescription.js';
import RadiologyRequest from '../models/RadiologyRequest.js';
import { nextPatientSerial } from '../utils/serial.js';
import { publicPatient } from '../utils/sanitize.js';
import { safeSearchRegex } from '../utils/regex.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { assertTreatingDoctor } from '../utils/access.js';
import { parsePagination, buildMeta } from '../utils/pagination.js';
import { normalizePhone, toLatinDigits } from '../utils/phone.js';
import { updateClinicalProfile } from '../services/patientClinicalService.js';
import { buildPatientsWorkbook } from '../services/patientExportService.js';
import { attachDiscounts } from '../services/patientDiscountService.js';
import { getPatientTimeline } from '../services/timelineService.js';

function normalizeName(name = '') {
  return String(name)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLowerCase();
}

async function findPhoneDuplicates(phoneNormalized, fullName, excludeId = null) {
  if (!phoneNormalized) return [];
  const query = { phoneNormalized };
  if (excludeId) query._id = { $ne: excludeId };
  const matches = await Patient.find(query).limit(5);
  const targetName = normalizeName(fullName);
  return matches.map((m) => ({
    id: m._id,
    serialNumber: m.serialNumber,
    fullName: m.fullName,
    age: publicPatient(m).age,
    gender: m.gender,
    active: m.active,
    sameName: Boolean(targetName) && normalizeName(m.fullName) === targetName
  }));
}

export const listPatients = asyncHandler(async (req, res) => {
  const { q = '', active = 'true' } = req.query;
  const filter = {};
  if (active !== 'all') {
    filter.active = active !== 'false';
  }
  if (req.user.role === 'DOCTOR') {
    const patientIds = await Visit.distinct('patient', { doctor: req.user._id });
    filter._id = { $in: patientIds };
  }
  if (q) {
    const regex = safeSearchRegex(q);
    const orConditions = [{ fullName: regex }, { serialNumber: regex }, { phone: regex }];
    const digits = toLatinDigits(q).replace(/\D/g, '');
    if (digits.length >= 5) {
      orConditions.push({ phoneNormalized: safeSearchRegex(digits) });
    }
    filter.$or = orConditions;
  }
  const { hasPagination, page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  if (!hasPagination) {
    const patients = await Patient.find(filter).sort({ createdAt: -1 }).limit(limit);
    return res.json({ success: true, data: await withReferrals(patients, req.user.role) });
  }
  const [patients, total] = await Promise.all([
    Patient.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Patient.countDocuments(filter)
  ]);
  res.json({ success: true, data: await withReferrals(patients, req.user.role), meta: buildMeta({ page, limit, total }) });
});

const withReferrals = async (patients, role) => {
  const list = patients.map((p) => publicPatient(p, role));
  return role === 'RECEPTIONIST' || role === 'ADMIN' ? attachDiscounts(patients, list) : list;
};

export const createPatient = asyncHandler(async (req, res) => {
  const { fullName, age, dateOfBirth, gender, phone, address, emergencyContact, medicalNotes, messagingConsent, confirmDuplicate, discountPercent, discountNote } = req.body;
  if (!fullName || !phone || (age === undefined && !dateOfBirth)) {
    throw new ApiError(400, 'Full name, phone and age or date of birth are required');
  }

  const phoneNormalized = normalizePhone(phone);
  const duplicates = await findPhoneDuplicates(phoneNormalized, fullName);
  if (duplicates.length > 0 && !confirmDuplicate) {
    throw new ApiError(409, 'يوجد مريض مسجل بنفس رقم الهاتف', {
      code: 'DUPLICATE_PHONE',
      details: duplicates
    });
  }

  const consentData = messagingConsent?.granted
    ? {
        granted: true,
        channel: messagingConsent.channel && messagingConsent.channel !== 'NONE' ? messagingConsent.channel : 'WHATSAPP',
        grantedAt: new Date(),
        recordedBy: req.user._id
      }
    : {
        granted: false,
        channel: messagingConsent?.channel || 'NONE'
      };

  const patient = await Patient.create({
    serialNumber: await nextPatientSerial(),
    fullName,
    age,
    dateOfBirth,
    gender,
    phone,
    address,
    emergencyContact,
    medicalNotes,
    messagingConsent: consentData,
    // الخصم الدائم يحدده المدير فقط
    ...(req.user.role === 'ADMIN' && Number(discountPercent) > 0
      ? { discountPercent: Number(discountPercent), discountNote, discountSetBy: req.user._id }
      : {})
  });

  await audit(req, 'PATIENT_CREATED', 'Patient', patient._id, {
    serialNumber: patient.serialNumber,
    ...(confirmDuplicate && duplicates.length > 0 ? { duplicateOf: duplicates.map((d) => String(d.id)) } : {})
  });
  if (consentData.granted) {
    await audit(req, 'PATIENT_CONSENT_CHANGED', 'Patient', patient._id, {
      previousGranted: false,
      newGranted: true,
      channel: consentData.channel
    });
  }

  res.status(201).json({ success: true, data: publicPatient(patient, req.user.role) });
});

export const getPatient = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.id, req.user);
  const patient = await Patient.findById(req.params.id);
  if (!patient || !patient.active) throw new ApiError(404, 'Patient not found');
  res.json({ success: true, data: publicPatient(patient, req.user.role, { includeClinical: true }) });
});

export const updatePatientClinicalProfile = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.id, req.user);
  const updated = await updateClinicalProfile(req.params.id, req.body, req.user, req);
  res.json({ success: true, data: updated });
});

export const getPatientTimelineController = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id).select('_id');
  if (!patient) throw new ApiError(404, 'Patient not found');

  await assertTreatingDoctor(patient._id, req.user);
  if (req.user.role === 'DOCTOR' || req.user.role === 'ADMIN') {
    await audit(req, 'PATIENT_TIMELINE_VIEWED', 'Patient', patient._id, { role: req.user.role });
  }

  const { page, limit } = parsePagination(req.query, { defaultLimit: 30, maxLimit: 100 });
  const types = req.query.types
    ? String(req.query.types).split(',').map((t) => t.trim()).filter(Boolean)
    : [];

  const { items, meta } = await getPatientTimeline(patient._id, req.user, { page, limit, types });
  res.json({ success: true, data: items, meta });
});

export const updatePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new ApiError(404, 'Patient not found');

  const { confirmDuplicate, messagingConsent } = req.body;
  const newPhone = req.body.phone;
  if (newPhone !== undefined) {
    const newNormalized = normalizePhone(newPhone);
    if (newNormalized && newNormalized !== patient.phoneNormalized && !confirmDuplicate) {
      const duplicates = await findPhoneDuplicates(newNormalized, req.body.fullName || patient.fullName, patient._id);
      if (duplicates.length > 0) {
        throw new ApiError(409, 'يوجد مريض مسجل بنفس رقم الهاتف', {
          code: 'DUPLICATE_PHONE',
          details: duplicates
        });
      }
    }
  }

  const allowed = ['fullName', 'age', 'dateOfBirth', 'gender', 'phone', 'address', 'emergencyContact', 'medicalNotes'];
  const changedFields = [];
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      patient[key] = req.body[key];
      changedFields.push(key);
    }
  }

  let consentChanged = null;
  if (messagingConsent) {
    const prevGranted = Boolean(patient.messagingConsent?.granted);
    const nextGranted = messagingConsent.granted !== undefined ? Boolean(messagingConsent.granted) : prevGranted;
    const nextChannel = messagingConsent.channel || patient.messagingConsent?.channel || (nextGranted ? 'WHATSAPP' : 'NONE');

    patient.messagingConsent = {
      ...(patient.messagingConsent?.toObject ? patient.messagingConsent.toObject() : patient.messagingConsent || {}),
      granted: nextGranted,
      channel: nextGranted ? (nextChannel === 'NONE' ? 'WHATSAPP' : nextChannel) : (messagingConsent.channel || 'NONE')
    };

    if (!prevGranted && nextGranted) {
      patient.messagingConsent.grantedAt = new Date();
      patient.messagingConsent.withdrawnAt = undefined;
      patient.messagingConsent.recordedBy = req.user._id;
      consentChanged = { previousGranted: false, newGranted: true, channel: patient.messagingConsent.channel };
    } else if (prevGranted && !nextGranted) {
      patient.messagingConsent.withdrawnAt = new Date();
      patient.messagingConsent.recordedBy = req.user._id;
      consentChanged = { previousGranted: true, newGranted: false, channel: patient.messagingConsent.channel };
    }
    changedFields.push('messagingConsent');
  }

  await patient.save();
  await audit(req, 'PATIENT_UPDATED', 'Patient', patient._id, { fields: changedFields });
  if (consentChanged) {
    await audit(req, 'PATIENT_CONSENT_CHANGED', 'Patient', patient._id, consentChanged);
  }
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

export const deactivatePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!patient) throw new ApiError(404, 'Patient not found');
  await audit(req, 'PATIENT_DEACTIVATED', 'Patient', patient._id);
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

export const reactivatePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findByIdAndUpdate(req.params.id, { active: true }, { new: true });
  if (!patient) throw new ApiError(404, 'Patient not found');
  await audit(req, 'PATIENT_REACTIVATED', 'Patient', patient._id);
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

export const getPatientHistory = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new ApiError(404, 'Patient not found');

  await assertTreatingDoctor(patient._id, req.user);
  await audit(req, 'PATIENT_HISTORY_VIEWED', 'Patient', patient._id, { patientId: String(patient._id), readerRole: req.user.role });

  const visits = await Visit.find({ patient: patient._id }).sort({ visitDate: -1 })
    .populate('doctor', 'name').populate('specialty', 'name code');

  if (req.user.role === 'RECEPTIONIST') {
    const history = visits.map((visit) => ({
      visit: {
        _id: visit._id,
        id: visit.id,
        visitDate: visit.visitDate,
        status: visit.status,
        specialty: visit.specialty,
        doctor: visit.doctor
      }
    }));
    return res.json({ success: true, data: { patient: publicPatient(patient, req.user.role), history } });
  }

  const prescriptions = await Prescription.find({ patient: patient._id }).select('visit diagnosis treatment items status createdAt');
  const radiologyRequests = await RadiologyRequest.find({ patient: patient._id }).select('visit examType serviceName bodyPart status result requestedAt completedAt');

  const prescriptionByVisit = new Map(prescriptions.map((item) => [String(item.visit), item]));
  const radiologyByVisit = new Map();
  radiologyRequests.forEach((item) => {
    const key = String(item.visit);
    if (!radiologyByVisit.has(key)) radiologyByVisit.set(key, []);
    radiologyByVisit.get(key).push(item);
  });

  const history = visits.map((visit) => ({
    visit,
    prescription: prescriptionByVisit.get(String(visit._id)) || null,
    radiologyRequests: radiologyByVisit.get(String(visit._id)) || []
  }));

  res.json({ success: true, data: { patient: publicPatient(patient, req.user.role), history } });
});

// المدير: تحديد/إلغاء الخصم الدائم للمريض (نسبة مئوية على كل ما يُطلب منه)
export const setPatientDiscount = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new ApiError(404, 'المريض غير موجود');
  const before = patient.discountPercent || 0;
  patient.discountPercent = req.body.discountPercent;
  patient.discountNote = req.body.discountNote || '';
  patient.discountSetBy = req.user._id;
  await patient.save();
  await audit(req, 'PATIENT_DISCOUNT_SET', 'Patient', patient._id, { before, after: patient.discountPercent });
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

// تسجيل المريض كقريب موظف: الموظف يسجّل قريبه هو فقط، وبنسبته التي حددها المدير
export const setStaffRelative = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new ApiError(404, 'المريض غير موجود');
  const isAdmin = req.user.role === 'ADMIN';
  const employeeId = isAdmin && req.body.employeeId ? req.body.employeeId : req.user._id;
  const employee = await User.findById(employeeId).select('name role active referralDiscountPercent');
  if (!employee || !employee.active || employee.role === 'ADMIN') throw new ApiError(400, 'الموظف غير صالح');
  if (!(Number(employee.referralDiscountPercent) > 0)) {
    throw new ApiError(409, 'لم يحدد المدير نسبة خصم لهذا الموظف بعد');
  }
  if (patient.staffRelative?.employee && !isAdmin) {
    throw new ApiError(409, 'المريض مسجل كقريب موظف بالفعل؛ التعديل من المدير فقط');
  }
  patient.staffRelative = { employee: employee._id, relationship: req.body.relationship || '', setBy: req.user._id, setAt: new Date() };
  await patient.save();
  await audit(req, 'PATIENT_STAFF_RELATIVE_SET', 'Patient', patient._id, { employee: String(employee._id), percent: employee.referralDiscountPercent });
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

export const removeStaffRelative = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new ApiError(404, 'المريض غير موجود');
  patient.staffRelative = undefined;
  await patient.save();
  await audit(req, 'PATIENT_STAFF_RELATIVE_REMOVED', 'Patient', patient._id);
  res.json({ success: true, data: publicPatient(patient, req.user.role) });
});

// المدير: تصدير بيانات المرضى إلى Excel
export const exportPatients = asyncHandler(async (req, res) => {
  const { workbook, count } = await buildPatientsWorkbook({ q: String(req.query.q || ''), active: String(req.query.active || 'all') });
  await audit(req, 'PATIENTS_EXPORTED', 'Patient', null, { count });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="patients-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
});
