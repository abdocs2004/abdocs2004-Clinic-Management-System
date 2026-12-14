import { BRAND } from '../config/brand.js';
import { getClinicProfileData } from '../services/documentService.js';
import mongoose from 'mongoose';
import Visit from '../models/Visit.js';
import DentalProcedure from '../models/DentalProcedure.js';
import {
  cancelPlanItem,
  createEntry,
  createPlanItem,
  getChart,
  listPlan,
  listVisitEntries,
  openTreatments,
  setDentition,
  toothHistory,
  updateEntry,
  updatePlanItem,
  voidEntry,
} from '../services/dentalService.js';
import { getSetting, setSetting } from '../services/settingsService.js';
import { assertOwnsVisit, assertTreatingDoctor } from '../utils/access.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { isValidFdi } from '../config/dental.js';

export const getPatientDentalChart = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const data = await getChart(id, { asOf: req.query.asOf });
  res.json({ success: true, data });
});

export const putPatientDentition = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const data = await setDentition(id, req.body.mode, req.user);
  res.json({ success: true, data });
});

export const getPatientToothHistory = asyncHandler(async (req, res) => {
  const { id, fdi } = req.params;
  if (!isValidFdi(Number(fdi))) throw new ApiError(400, 'رقم السن (FDI) غير صالح');
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const data = await toothHistory(id, Number(fdi));
  res.json({ success: true, data });
});

export const getVisitDentalEntries = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.visitId).lean();
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  if (req.user.role === 'DOCTOR') {
    assertOwnsVisit(visit, req.user);
  }
  const data = await listVisitEntries(visit._id);
  res.json({ success: true, data });
});

export const postVisitDentalEntry = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.visitId);
  const entry = await createEntry(visit, req.body, req.user);
  res.status(201).json({ success: true, data: entry });
});

export const patchVisitDentalEntry = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.visitId);
  if (!mongoose.isValidObjectId(req.params.entryId)) throw new ApiError(404, 'المدخل غير موجود');
  const entry = await updateEntry(visit, req.params.entryId, req.body, req.user);
  res.json({ success: true, data: entry });
});

export const deleteVisitDentalEntry = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.visitId);
  if (!mongoose.isValidObjectId(req.params.entryId)) throw new ApiError(404, 'المدخل غير موجود');
  const entry = await voidEntry(req.params.entryId, req.body?.reason, req.user, { isAdmin: false, visit });
  res.json({ success: true, data: entry });
});

export const postAdminVoidDentalEntry = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'المدخل غير موجود');
  const entry = await voidEntry(req.params.id, req.body.reason, req.user, { isAdmin: true });
  res.json({ success: true, data: entry });
});

export const listDentalProcedures = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role !== 'ADMIN') {
    filter.active = true;
  }
  const { dentition } = req.query;
  if (dentition === 'PERMANENT' || dentition === 'PRIMARY') {
    filter.dentition = { $in: [dentition, 'BOTH'] };
  }
  const data = await DentalProcedure.find(filter).sort({ order: 1, nameAr: 1 }).lean();
  res.json({ success: true, data });
});

export const createDentalProcedure = asyncHandler(async (req, res) => {
  const doc = await DentalProcedure.create(req.body);
  await audit(req.user, 'DENTAL_PROCEDURE_CREATED', 'DentalProcedure', doc._id, {
    code: doc.code,
  });
  res.status(201).json({ success: true, data: doc });
});

export const updateDentalProcedure = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'الإجراء غير موجود');
  const doc = await DentalProcedure.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true, runValidators: true });
  if (!doc) throw new ApiError(404, 'الإجراء غير موجود');
  await audit(req.user, 'DENTAL_PROCEDURE_UPDATED', 'DentalProcedure', doc._id, {
    code: doc.code,
    active: doc.active,
  });
  res.json({ success: true, data: doc });
});

export const getPatientDentalPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const data = await listPlan(id);
  res.json({ success: true, data });
});

export const postPatientDentalPlanItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const item = await createPlanItem(id, req.body, req.user);
  res.status(201).json({ success: true, data: item });
});

export const patchPatientDentalPlanItem = asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  if (!mongoose.isValidObjectId(itemId)) throw new ApiError(404, 'بند الخطة غير موجود');
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const item = await updatePlanItem(id, itemId, req.body, req.user);
  res.json({ success: true, data: item });
});

export const postCancelPatientDentalPlanItem = asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  if (!mongoose.isValidObjectId(itemId)) throw new ApiError(404, 'بند الخطة غير موجود');
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  const item = await cancelPlanItem(id, itemId, req.body.reason, req.user);
  res.json({ success: true, data: item });
});

export const getDentalOpenTreatments = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const overdueOnly = req.query.overdueOnly === 'true' || req.query.overdueOnly === '1';
  const result = await openTreatments(req.user, { page, limit, overdueOnly });
  res.json({ success: true, data: result.items, meta: result.meta });
});

export const postDentalPrintLog = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (req.user.role === 'DOCTOR') {
    await assertTreatingDoctor(id, req.user);
  }
  await audit(req.user, 'DENTAL_PRINTED', 'Patient', id, { type: req.body.type });
  res.json({ success: true, data: { logged: true } });
});

export const getClinicProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await getClinicProfileData() });
});

export const patchAdminClinicProfile = asyncHandler(async (req, res) => {
  const current = (await getSetting('clinic.profile')) || {};
  const fallbackName = await getSetting('clinic.name', BRAND.name);
  const next = {
    name: req.body.name !== undefined ? req.body.name : (current.name || fallbackName || BRAND.name),
    phone: req.body.phone !== undefined ? req.body.phone : (current.phone || ''),
    address: req.body.address !== undefined ? req.body.address : (current.address || BRAND.address),
    currency: req.body.currency !== undefined ? req.body.currency : (current.currency || 'ج.م'),
  };
  await setSetting('clinic.profile', next, req.user._id);
  if (req.body.name !== undefined) {
    await setSetting('clinic.name', next.name, req.user._id);
  }
  await audit(req.user, 'CLINIC_PROFILE_UPDATED', 'Setting', null, { hasPhone: Boolean(next.phone), hasAddress: Boolean(next.address) });
  res.json({ success: true, data: next });
});
