import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import {
  addLineSchema,
  addMovementSchema,
  applyDiscountSchema,
  createManualInvoiceSchema,
  createServiceSchema,
  doctorPricesSchema,
  recordPaymentSchema,
  recordRefundSchema,
  updateLineSchema,
  updateServiceSchema,
  voidInvoiceSchema,
} from '../validators/billingValidators.js';
import {
  deleteInvoiceLine,
  getBillingVisitStatus,
  getInvoiceById,
  getInvoicePdf,
  getInvoices,
  getMyCurrentShift,
  getPaymentById,
  getServices,
  getShiftById,
  getShifts,
  patchInvoiceLine,
  patchService,
  postInvoiceForVisit,
  postInvoiceLine,
  postInvoicePayment,
  postInvoiceRefund,
  postIssueInvoice,
  postManualInvoice,
  postPullDental,
  postService,
  postShiftMovement,
  postVoidInvoice,
  putInvoiceDiscount,
  putServiceDoctorPrices,
} from '../controllers/billingController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();
router.use(authenticate);

// Services catalog
router.get('/services', can('services:read'), getServices);
router.post('/services', can('services:write'), validate({ body: createServiceSchema }), postService);
router.patch('/services/:id', validateObjectId('id'), can('services:write'), validate({ body: updateServiceSchema }), patchService);
router.delete('/services/:id', validateObjectId('id'), can('services:write'), deleteEntity('service'));
router.put('/services/:id/doctor-prices', validateObjectId('id'), can('services:write'), validate({ body: doctorPricesSchema }), putServiceDoctorPrices);

// Invoices
router.post('/invoices/for-visit/:visitId', validateObjectId('visitId'), can('invoices:create'), postInvoiceForVisit);
router.post('/invoices', can('invoices:create'), validate({ body: createManualInvoiceSchema }), postManualInvoice);
router.get('/invoices', can('invoices:read'), getInvoices);
router.get('/invoices/:id', validateObjectId('id'), can('invoices:read'), getInvoiceById);
router.get('/invoices/:id/pdf', validateObjectId('id'), can('invoices:read'), getInvoicePdf);

router.post('/invoices/:id/lines', validateObjectId('id'), can('invoices:edit'), validate({ body: addLineSchema }), postInvoiceLine);
router.patch('/invoices/:id/lines/:lineId', validateObjectId('id'), validateObjectId('lineId'), can('invoices:edit'), validate({ body: updateLineSchema }), patchInvoiceLine);
router.delete('/invoices/:id/lines/:lineId', validateObjectId('id'), validateObjectId('lineId'), can('invoices:edit'), deleteInvoiceLine);

router.post('/invoices/:id/pull-dental', validateObjectId('id'), can('invoices:edit'), postPullDental);
router.put('/invoices/:id/discount', validateObjectId('id'), can('invoices:edit'), validate({ body: applyDiscountSchema }), putInvoiceDiscount);
router.post('/invoices/:id/issue', validateObjectId('id'), can('invoices:edit'), postIssueInvoice);
router.post('/invoices/:id/void', validateObjectId('id'), can('invoices:edit'), validate({ body: voidInvoiceSchema }), postVoidInvoice);

// Payments & Refunds
router.post('/invoices/:id/payments', validateObjectId('id'), can('payments:create'), validate({ body: recordPaymentSchema }), postInvoicePayment);
router.post('/invoices/:id/refunds', validateObjectId('id'), can('payments:refund'), validate({ body: recordRefundSchema }), postInvoiceRefund);
router.get('/payments/:id', validateObjectId('id'), can('invoices:read'), getPaymentById);

// Cash Shifts
router.get('/shifts/current', can('shifts:own'), getMyCurrentShift);
router.post('/shifts/:id/movements', validateObjectId('id'), can('shifts:own'), validate({ body: addMovementSchema }), postShiftMovement);
router.get('/shifts', can('shifts:manage'), getShifts);
router.get('/shifts/:id', validateObjectId('id'), can('shifts:manage'), getShiftById);

// Visit billing status
router.get('/billing/visit-status', can('billing:status'), getBillingVisitStatus);

export default router;
