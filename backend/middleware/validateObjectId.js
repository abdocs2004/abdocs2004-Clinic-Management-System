import mongoose from 'mongoose';
import { ApiError } from '../utils/apiError.js';

// Validates one or more :param route params as Mongo ObjectIds before the
// controller runs, so malformed ids fail fast with a clear 400 instead of
// falling through to a CastError caught later in the error handler.
export const validateObjectId = (...params) => (req, res, next) => {
  for (const param of params) {
    const value = req.params[param];
    if (!mongoose.isValidObjectId(value)) {
      return next(new ApiError(400, `Invalid identifier for "${param}"`));
    }
  }
  next();
};
