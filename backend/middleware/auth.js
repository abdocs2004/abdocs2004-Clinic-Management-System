import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Authenticates the request AND re-checks the user's current active status
// on every call. A JWT stays cryptographically valid for its full 8h
// lifetime, so without this DB check a deactivated staff member could keep
// using the system until their token happened to expire.
export const authenticate = asyncHandler(async (req, res, next) => {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required');

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }

  const user = await User.findById(payload._id).select('name email role active specialty passwordChangedAt');
  if (!user || !user.active) throw new ApiError(401, 'Account is no longer active');

  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw new ApiError(401, 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول من جديد');
  }

  req.user = { _id: user._id, name: user.name, email: user.email, role: user.role, specialty: user.specialty };
  next();
});

export const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You are not allowed to perform this action'));
  next();
};
