import DoctorReferral from '../models/DoctorReferral.js';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { normalizePhone } from '../utils/phone.js';

export const listMine = asyncHandler(async (req, res) => {
  const [items, me] = await Promise.all([
    DoctorReferral.find({ doctor: req.user._id, active: true }).sort({ createdAt: -1 }).lean(),
    User.findById(req.user._id).select('referralDiscountPercent').lean(),
  ]);
  res.json({ success: true, data: { discountPercent: me?.referralDiscountPercent || 0, items } });
});

export const createReferral = asyncHandler(async (req, res) => {
  const phoneNormalized = normalizePhone(req.body.phone);
  if (!phoneNormalized) throw new ApiError(400, 'رقم الهاتف غير صالح');
  const dup = await DoctorReferral.exists({ doctor: req.user._id, phoneNormalized, active: true });
  if (dup) throw new ApiError(409, 'هذا القريب مسجل لديك بالفعل بنفس رقم الهاتف');
  const doc = await DoctorReferral.create({ ...req.body, doctor: req.user._id });
  await audit(req, 'REFERRAL_CREATED', 'DoctorReferral', doc._id, { fullName: doc.fullName });
  res.status(201).json({ success: true, data: doc });
});

export const updateReferral = asyncHandler(async (req, res) => {
  const doc = await DoctorReferral.findOne({ _id: req.params.id, doctor: req.user._id, active: true });
  if (!doc) throw new ApiError(404, 'السجل غير موجود');
  for (const key of ['fullName', 'phone', 'relationship', 'notes']) {
    if (req.body[key] !== undefined) doc[key] = req.body[key];
  }
  try {
    await doc.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'هذا القريب مسجل لديك بالفعل بنفس رقم الهاتف');
    throw err;
  }
  res.json({ success: true, data: doc });
});

export const removeReferral = asyncHandler(async (req, res) => {
  const doc = await DoctorReferral.findOneAndUpdate(
    { _id: req.params.id, doctor: req.user._id, active: true },
    { active: false },
    { new: true }
  );
  if (!doc) throw new ApiError(404, 'السجل غير موجود');
  await audit(req, 'REFERRAL_REMOVED', 'DoctorReferral', doc._id);
  res.json({ success: true, data: { id: doc._id } });
});
