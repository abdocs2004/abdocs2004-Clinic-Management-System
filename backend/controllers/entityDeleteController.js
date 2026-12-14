import Room from '../models/Room.js';
import Specialty from '../models/Specialty.js';
import Service from '../models/Service.js';
import MedicalServiceCategory from '../models/MedicalServiceCategory.js';
import DentalProcedure from '../models/DentalProcedure.js';
import CompensationProfile from '../models/CompensationProfile.js';
import PayrollStatement from '../models/PayrollStatement.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import Invoice from '../models/Invoice.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findReferences, inUseMessage } from '../utils/references.js';

// حذف آمن: لا يُحذف أي عنصر مرتبط بسجلات (زيارات/فواتير/...)؛ يُطلب تعطيله بدلًا من ذلك.
// الفواتير والمدفوعات والزيارات وكشوف الرواتب لا تُحذف إطلاقًا.
const KINDS = {
  room: { Model: Room, ref: 'Room', what: 'الغرفة', action: 'ROOM_DELETED', name: (d) => d.name },
  specialty: { Model: Specialty, ref: 'Specialty', what: 'التخصص', action: 'SPECIALTY_DELETED', name: (d) => d.name },
  medicalCategory: { Model: MedicalServiceCategory, ref: 'MedicalServiceCategory', what: 'التصنيف', action: 'MEDICAL_CATEGORY_DELETED', name: (d) => d.nameAr || d.name },
  dentalProcedure: { Model: DentalProcedure, ref: 'DentalProcedure', what: 'الإجراء', action: 'DENTAL_PROCEDURE_DELETED', name: (d) => d.nameAr || d.name },
  patient: { Model: Patient, ref: 'Patient', what: 'المريض', action: 'PATIENT_DELETED', name: (d) => d.fullName },
  service: {
    Model: Service, ref: 'Service', what: 'الخدمة', action: 'SERVICE_DELETED', name: (d) => d.nameAr || d.name,
    extra: async (doc) => (doc.code && await Invoice.exists({ 'lines.serviceCode': doc.code }) ? ['فواتير'] : []),
  },
  payrollProfile: {
    Model: CompensationProfile, ref: 'CompensationProfile', what: 'ملف الراتب', action: 'PAYROLL_PROFILE_DELETED', name: () => 'ملف راتب',
    extra: async (doc) => (await PayrollStatement.exists({ doctor: doc.doctor }) ? ['كشوف رواتب للدكتور'] : []),
  },
  user: {
    Model: User, ref: 'User', what: 'المستخدم', action: 'USER_DELETED', name: (d) => d.name,
    guard: async (doc, req) => {
      if (String(doc._id) === String(req.user._id)) throw new ApiError(400, 'لا يمكنك حذف حسابك الحالي');
      if (doc.role === 'ADMIN' && !(await User.exists({ role: 'ADMIN', active: true, _id: { $ne: doc._id } }))) {
        throw new ApiError(400, 'لا يمكن حذف آخر حساب إدارة');
      }
    },
  },
};

export const deleteEntity = (kind) => {
  const cfg = KINDS[kind];
  if (!cfg) throw new Error(`unknown entity kind: ${kind}`);
  return asyncHandler(async (req, res) => {
    const doc = await cfg.Model.findById(req.params.id);
    if (!doc) throw new ApiError(404, `${cfg.what} غير موجود`);
    if (cfg.guard) await cfg.guard(doc, req);
    const labels = [...new Set([...(await findReferences(cfg.ref, doc._id)), ...(cfg.extra ? await cfg.extra(doc) : [])])];
    if (labels.length) throw new ApiError(409, inUseMessage(cfg.what, labels), 'IN_USE');
    await doc.deleteOne();
    await audit(req, cfg.action, cfg.Model.modelName, doc._id, { name: cfg.name(doc) });
    res.json({ success: true, data: { id: String(doc._id) } });
  });
};
