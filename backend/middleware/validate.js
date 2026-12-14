import { ApiError } from '../utils/apiError.js';

export const validate = (schemas = {}) => (req, res, next) => {
  try {
    if (schemas.params) {
      req.params = schemas.params.parse(req.params);
    }
    if (schemas.query) {
      req.query = schemas.query.parse(req.query);
    }
    if (schemas.body) {
      req.body = schemas.body.parse(req.body);
    }
    return next();
  } catch (error) {
    if (error?.issues?.length) {
      const first = error.issues[0];
      const field = first.path?.length ? first.path.join('.') : 'الطلب';
      return next(new ApiError(400, `خطأ في الحقل (${field}): ${first.message}`));
    }
    return next(error);
  }
};
