import User, { USER_ROLES } from '../models/User.js';
import { publicUser } from '../utils/sanitize.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildMeta } from '../utils/pagination.js';

// General staff-account management. Restricted to ADMIN (see README for the
// reasoning: this used to live under Receptionist before the ADMIN role
// existed; now that it does, provisioning any login belongs exclusively to
// Admin so a front-desk account can never mint itself extra privileges).
export const listUsers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.role) filter.role = req.query.role;
  const { hasPagination, page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  if (!hasPagination) {
    const users = await User.find(filter).populate('specialty', 'name code').sort({ createdAt: -1 });
    return res.json({ success: true, data: users.map(publicUser) });
  }
  const [users, total] = await Promise.all([
    User.find(filter).populate('specialty', 'name code').sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);
  res.json({ success: true, data: users.map(publicUser), meta: buildMeta({ page, limit, total }) });
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role, specialty, referralDiscountPercent } = req.body;
  if (!name || !email || !password || !USER_ROLES.includes(role)) {
    throw new ApiError(400, 'Name, email, password and a valid role are required');
  }
  if (role === 'DOCTOR' && !specialty) throw new ApiError(400, 'A doctor account requires a specialty');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, 'A user with this email already exists');

  const user = await User.create({ name, email, password, role, specialty: role === 'DOCTOR' ? specialty : undefined, ...(role !== 'ADMIN' && referralDiscountPercent !== undefined ? { referralDiscountPercent } : {}) });
  await audit(req, 'USER_CREATED', 'User', user._id, { role: user.role });
  res.status(201).json({ success: true, data: publicUser(await user.populate('specialty', 'name code')) });
});

export const setUserActive = asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) throw new ApiError(400, 'You cannot change your own account status');
  const user = await User.findByIdAndUpdate(req.params.id, { active: Boolean(req.body.active) }, { new: true }).populate('specialty', 'name code');
  if (!user) throw new ApiError(404, 'User not found');
  await audit(req, 'USER_STATUS_CHANGED', 'User', user._id, { active: user.active });
  res.json({ success: true, data: publicUser(user) });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { password } = req.body;
  if (!password || password.length < 8) throw new ApiError(400, 'A new password of at least 8 characters is required');
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  user.password = password;
  user.passwordChangedAt = new Date();
  await user.save();
  await audit(req, 'PASSWORD_RESET', 'User', user._id, { targetRole: user.role });
  res.json({ success: true, data: publicUser(user) });
});

// تعديل بيانات الموظف ونسبة خصم أقاربه (تحددها الإدارة)
export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  const { name, email, referralDiscountPercent } = req.body;
  if (name !== undefined) user.name = name;
  if (email !== undefined && email.toLowerCase() !== user.email) {
    if (await User.exists({ email: email.toLowerCase(), _id: { $ne: user._id } })) throw new ApiError(409, 'A user with this email already exists');
    user.email = email.toLowerCase();
  }
  if (referralDiscountPercent !== undefined) {
    if (user.role === 'ADMIN') throw new ApiError(400, 'لا ينطبق خصم الأقارب على حساب الإدارة');
    user.referralDiscountPercent = referralDiscountPercent;
  }
  await user.save();
  await audit(req, 'USER_UPDATED', 'User', user._id, { fields: Object.keys(req.body) });
  res.json({ success: true, data: publicUser(await user.populate('specialty', 'name code')) });
});
