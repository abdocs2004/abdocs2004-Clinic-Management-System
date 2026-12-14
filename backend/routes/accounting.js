import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import {
  closeDaySchema,
  reopenDaySchema,
  reviewShiftSchema,
  updateBillingConfigSchema,
} from '../validators/accountingValidators.js';
import {
  getAccountingAlertsCtrl,
  getAccountingDashboardCtrl,
  getBillingConfigCtrl,
  getClosingByDayCtrl,
  getClosingDaysCtrl,
  getClosingPreviewCtrl,
  getDailyReportCtrl,
  getDiscountsReportCtrl,
  getOutstandingReportCtrl,
  getRevenueReportCtrl,
  getShiftDetailsCtrl,
  getEmployeesReportCtrl,
  getEmployeeProfileCtrl,
  getMyEmployeeProfileCtrl,
  getShiftsReportCtrl,
  getVoidsRefundsReportCtrl,
  postCloseDayCtrl,
  postReopenDayCtrl,
  postReviewShift,
  putBillingConfigCtrl,
} from '../controllers/accountingController.js';

const router = Router();
router.use(authenticate);

// Shifts review & details
router.post('/shifts/:id/review', validateObjectId('id'), can('shifts:review'), validate({ body: reviewShiftSchema }), postReviewShift);
router.get('/shifts/:id/details', validateObjectId('id'), can('shifts:manage'), getShiftDetailsCtrl);

// Day closing
router.get('/closing/days', can('closing:read'), getClosingDaysCtrl);
router.get('/closing/:dayKey/preview', can('closing:read'), getClosingPreviewCtrl);
router.post('/closing/:dayKey/close', can('closing:close'), validate({ body: closeDaySchema }), postCloseDayCtrl);
router.post('/closing/:dayKey/reopen', can('closing:reopen'), validate({ body: reopenDaySchema }), postReopenDayCtrl);
router.get('/closing/:dayKey', can('closing:read'), getClosingByDayCtrl);

// Accounting dashboard, alerts, config
router.get('/accounting/alerts', can('accounting:alerts'), getAccountingAlertsCtrl);
router.get('/accounting/dashboard', can('accounting:alerts'), getAccountingDashboardCtrl);
router.get('/billing/config', can('billing:config-read'), getBillingConfigCtrl);
router.put('/billing/config', can('billing:config-write'), validate({ body: updateBillingConfigSchema }), putBillingConfigCtrl);

// Financial reports
router.get('/reports/daily', can('reports:finance'), getDailyReportCtrl);
router.get('/reports/revenue', can('reports:finance'), getRevenueReportCtrl);
router.get('/reports/outstanding', can('reports:finance'), getOutstandingReportCtrl);
router.get('/reports/employees', can('reports:finance'), getEmployeesReportCtrl);
router.get('/reports/employees/me', can('shifts:own'), getMyEmployeeProfileCtrl);
router.get('/reports/employees/:id', validateObjectId('id'), can('reports:finance'), getEmployeeProfileCtrl);
router.get('/reports/shifts', can('reports:finance'), getShiftsReportCtrl);
router.get('/reports/discounts', can('reports:finance'), getDiscountsReportCtrl);
router.get('/reports/voids-refunds', can('reports:finance'), getVoidsRefundsReportCtrl);

export default router;
