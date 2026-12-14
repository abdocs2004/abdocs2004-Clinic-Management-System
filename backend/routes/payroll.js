import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import {
  createCompensationProfileSchema,
  updateCompensationProfileSchema,
  createAdjustmentSchema,
  reopenPeriodSchema,
  payStatementSchema,
} from '../validators/payrollProfileValidators.js';
import {
  list,
  getOne,
  create,
  update,
  preview,
  listDoctors,
  getPeriod,
  createAdjustment,
  removeAdjustment,
  closePayrollPeriod,
  reopenPayrollPeriod,
  listAllStatements,
  getMyStatements,
  getStatement,
  exportStatementCsv,
  payStatement,
  getReport,
  exportReportCsv,
} from '../controllers/payrollProfileController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = express.Router();

router.use(authenticate);

router.get('/doctors', can('payroll:profile-read'), listDoctors);
router.get('/preview', can('payroll:calc'), preview);
router.get('/profiles', can('payroll:profile-read'), list);
router.get('/profiles/:id', can('payroll:profile-read'), getOne);
router.post('/profiles', can('payroll:profile-write'), validate(createCompensationProfileSchema), create);
router.patch('/profiles/:id', can('payroll:profile-write'), validate(updateCompensationProfileSchema), update);
router.delete('/profiles/:id', can('payroll:profile-write'), deleteEntity('payrollProfile'));

// Period, Adjustments & Statements (Phase 7)
router.get('/periods/:month', can('payroll:calc'), getPeriod);
router.post('/adjustments', can('payroll:close'), validate(createAdjustmentSchema), createAdjustment);
router.delete('/adjustments/:id', can('payroll:close'), removeAdjustment);
router.post('/periods/:month/close', can('payroll:close'), closePayrollPeriod);
router.post('/periods/:month/reopen', can('payroll:reopen'), validate(reopenPeriodSchema), reopenPayrollPeriod);

router.get('/statements', can('payroll:calc'), listAllStatements);
router.get('/my-statements', can('payroll:own-read'), getMyStatements);
router.get('/statements/:id', (req, res, next) => {
  if (req.user.role === 'DOCTOR') return can('payroll:own-read')(req, res, next);
  return can('payroll:calc')(req, res, next);
}, getStatement);
router.get('/statements/:id/csv', (req, res, next) => {
  if (req.user.role === 'DOCTOR') return can('payroll:own-read')(req, res, next);
  return can('payroll:calc')(req, res, next);
}, exportStatementCsv);

// Payout & Reports (Phase 8)
router.post('/statements/:id/pay', can('payroll:pay'), validate(payStatementSchema), payStatement);
router.get('/reports', can('payroll:calc'), getReport);
router.get('/reports/csv', can('payroll:calc'), exportReportCsv);

export default router;
