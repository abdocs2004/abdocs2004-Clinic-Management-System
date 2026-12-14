import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { publicUser } from '../utils/sanitize.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { permissionsForRole } from '../config/permissions.js';

const tokenFor = (user) => jwt.sign({ _id: user._id, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: '8h' });

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new ApiError(400, 'Email and password are required');
  const user = await User.findOne({ email: email.toLowerCase(), active: true }).select('+password').populate('specialty', 'name code uiProfile');
  if (!user || !(await user.comparePassword(password))) {
    await audit(null, 'LOGIN_FAILED', 'User', '', { email: email.toLowerCase(), ip: req.ip });
    throw new ApiError(401, 'Invalid credentials');
  }
  await audit({ user: { _id: user._id } }, 'LOGIN_SUCCESS', 'User', user._id, { role: user.role });
  res.json({ success: true, data: { token: tokenFor(user), user: publicUser(user), permissions: permissionsForRole(user.role) } });
});

export const me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('specialty', 'name code uiProfile');
  res.json({ success: true, data: { ...publicUser(user), permissions: permissionsForRole(user.role) } });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || newPassword.length < 8) {
    throw new ApiError(400, 'كلمة المرور الحالية والجديدة (8 أحرف على الأقل) مطلوبتان');
  }
  if (currentPassword === newPassword) {
    throw new ApiError(400, 'كلمة المرور الجديدة يجب أن تختلف عن الحالية');
  }

  const user = await User.findById(req.user._id).select('+password').populate('specialty', 'name code');
  if (!user || !(await user.comparePassword(currentPassword))) {
    throw new ApiError(401, 'كلمة المرور الحالية غير صحيحة');
  }

  user.password = newPassword;
  user.passwordChangedAt = new Date();
  await user.save();

  await audit(req, 'PASSWORD_CHANGED', 'User', user._id);
  res.json({
    success: true,
    data: { token: tokenFor(user), user: publicUser(user), permissions: permissionsForRole(user.role) }
  });
});
