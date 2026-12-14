import { PERMISSIONS } from '../config/permissions.js';
import { ApiError } from '../utils/apiError.js';

export const can = (...requiredPermissions) => (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, 'المصادقة مطلوبة'));
  }
  const allowed = requiredPermissions.some((permission) => {
    const roles = PERMISSIONS[permission];
    return Array.isArray(roles) && roles.includes(req.user.role);
  });
  if (!allowed) {
    return next(new ApiError(403, 'غير مصرح لك بتنفيذ هذا الإجراء'));
  }
  next();
};
