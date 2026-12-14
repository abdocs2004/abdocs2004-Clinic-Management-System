import CompensationProfile from '../models/CompensationProfile.js';
import User from '../models/User.js';
import { ApiError } from '../utils/apiError.js';

function normalizeEffectiveDate(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new ApiError(400, 'تاريخ السريان غير صالح', 'INVALID_DATE');
  }
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export async function listProfiles({ doctor, page = 1, limit = 50 }) {
  const filter = {};
  if (doctor) filter.doctor = doctor;
  const skip = (Math.max(1, Number(page)) - 1) * Math.min(100, Math.max(1, Number(limit)));
  const lim = Math.min(100, Math.max(1, Number(limit)));

  const [items, total] = await Promise.all([
    CompensationProfile.find(filter)
      .populate('doctor', 'name email role')
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .skip(skip)
      .limit(lim)
      .lean(),
    CompensationProfile.countDocuments(filter),
  ]);

  return { items, meta: { page: Number(page), limit: lim, total } };
}

export async function getProfileById(id) {
  const profile = await CompensationProfile.findById(id).populate('doctor', 'name email role').lean();
  if (!profile) throw new ApiError(404, 'ملف التعويضات غير موجود', 'NOT_FOUND');
  return profile;
}

export async function createProfile(data, actor) {
  const doctorUser = await User.findById(data.doctor).select('role name').lean();
  if (!doctorUser || doctorUser.role !== 'DOCTOR') {
    throw new ApiError(400, 'المستخدم المحدد ليس طبيبًا', 'INVALID_DOCTOR');
  }

  const effectiveFrom = normalizeEffectiveDate(data.effectiveFrom);
  const existing = await CompensationProfile.findOne({ doctor: data.doctor, effectiveFrom }).lean();
  if (existing) {
    throw new ApiError(409, 'يوجد ملف تعويضات لهذا الطبيب بنفس تاريخ السريان', 'DUPLICATE_EFFECTIVE_DATE');
  }

  const created = await CompensationProfile.create({
    ...data,
    effectiveFrom,
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  return CompensationProfile.findById(created._id).populate('doctor', 'name email role').lean();
}

export async function updateProfile(id, data, actor) {
  const profile = await CompensationProfile.findById(id);
  if (!profile) throw new ApiError(404, 'ملف التعويضات غير موجود', 'NOT_FOUND');

  if (data.effectiveFrom !== undefined) {
    const effectiveFrom = normalizeEffectiveDate(data.effectiveFrom);
    const conflict = await CompensationProfile.findOne({
      _id: { $ne: id },
      doctor: profile.doctor,
      effectiveFrom,
    }).lean();
    if (conflict) {
      throw new ApiError(409, 'يوجد ملف تعويضات لهذا الطبيب بنفس تاريخ السريان', 'DUPLICATE_EFFECTIVE_DATE');
    }
    profile.effectiveFrom = effectiveFrom;
  }

  if (data.baseSalaryCents !== undefined) profile.baseSalaryCents = data.baseSalaryCents;
  if (data.profitPercentBp !== undefined) profile.profitPercentBp = data.profitPercentBp;
  if (data.notes !== undefined) profile.notes = data.notes;
  profile.updatedBy = actor._id;

  await profile.save();
  return CompensationProfile.findById(profile._id).populate('doctor', 'name email role').lean();
}
