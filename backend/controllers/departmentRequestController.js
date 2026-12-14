import Visit from '../models/Visit.js';
import Invoice from '../models/Invoice.js';
import { WORKABLE_STATUS, OPEN_STATUS } from '../config/medicalOrders.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { assertOwnsVisit, assertTreatingDoctor } from '../utils/access.js';
import { parsePagination, buildMeta } from '../utils/pagination.js';
import { emitStaffEvent } from '../services/realtimeHub.js';
import { saveResultPdf, saveResultTextDocument } from '../services/documentService.js';
import { reconcilePaidOrders, syncWalkInVisit } from '../services/medicalOrderService.js';

const CLINICAL_ROLES = ['DOCTOR', 'ADMIN'];

/**
 * لوحة قسم تنفيذي (معمل / أشعة). نفس المنطق للقسمين:
 * - لا يظهر أو يُعالَج أي طلب غير مدفوع (PENDING_PAYMENT) — يُفرض هنا في الـ API لا في الواجهة.
 * - الحالات: PAID → IN_PROGRESS → COMPLETED (الإلغاء من مسار أوامر الخدمات المالي).
 */
export function createDepartmentController({ Model, event, auditPrefix, resultDocType, resultTitle, notStartedMessage }) {
  const populate = (query) => query
    .populate('patient', 'serialNumber fullName age gender')
    .populate('doctor', 'name')
    .populate('specialty', 'name code')
    .populate('visit', 'queueNumber visitType')
    .populate('invoice', 'number status')
    .populate('resultAttachment', 'title createdAt');

  const visibleStatuses = (role) => (CLINICAL_ROLES.includes(role) ? undefined : WORKABLE_STATUS);
  const emit = (request) => emitStaffEvent({ type: event, visitId: String(request.visit), status: request.status });

  const list = asyncHandler(async (req, res) => {
    await reconcilePaidOrders();
    const filter = { status: { $in: WORKABLE_STATUS } }; // حتى الإدارة لا ترى غير المدفوع هنا
    if (req.query.status) {
      if (!WORKABLE_STATUS.includes(req.query.status)) throw new ApiError(403, 'هذه الحالة غير متاحة في لوحة التنفيذ');
      filter.status = req.query.status;
    }
    const { hasPagination, page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
    const sort = { priority: -1, paidAt: 1, requestedAt: 1 };
    if (!hasPagination) return res.json({ success: true, data: await populate(Model.find(filter).sort(sort)) });
    const [data, total] = await Promise.all([populate(Model.find(filter).sort(sort).skip(skip).limit(limit)), Model.countDocuments(filter)]);
    res.json({ success: true, data, meta: buildMeta({ page, limit, total }) });
  });

  const dashboard = asyncHandler(async (req, res) => {
    await reconcilePaidOrders();
    const [paid, inProgress, completed, cancelled, urgent] = await Promise.all([
      Model.countDocuments({ status: 'PAID' }),
      Model.countDocuments({ status: 'IN_PROGRESS' }),
      Model.countDocuments({ status: 'COMPLETED' }),
      Model.countDocuments({ status: 'CANCELLED' }),
      Model.countDocuments({ status: { $in: ['PAID', 'IN_PROGRESS'] }, priority: true }),
    ]);
    res.json({ success: true, data: { paid, inProgress, completed, cancelled, urgent } });
  });

  // بدء التنفيذ: مسموح فقط لطلب مدفوع (وفاتورته مدفوعة فعلًا إن كانت له فاتورة)
  const start = asyncHandler(async (req, res) => {
    const current = await Model.findOne({ _id: req.params.id, status: 'PAID' }).lean();
    if (!current) throw new ApiError(409, notStartedMessage);
    if (current.invoice) {
      const inv = await Invoice.findById(current.invoice).select('status').lean();
      if (!inv || inv.status !== 'PAID') throw new ApiError(409, 'فاتورة الطلب غير مسددة');
    }
    const request = await Model.findOneAndUpdate({ _id: req.params.id, status: 'PAID' }, { status: 'IN_PROGRESS', startedAt: new Date() }, { new: true });
    if (!request) throw new ApiError(409, notStartedMessage);
    await audit(req, `${auditPrefix}_IN_PROGRESS`, Model.modelName, request._id);
    emit(request);
    res.json({ success: true, data: await populate(Model.findById(request._id)) });
  });

  // إنهاء التنفيذ: نتيجة نصية و/أو PDF يصل للدكتور الطالب ويُحفظ في سجل المريض
  const complete = asyncHandler(async (req, res) => {
    const result = (req.body.result || '').trim();
    if (!result && !req.file) throw new ApiError(400, 'أدخل النتيجة كتابةً أو أرفق ملف PDF');
    const current = await Model.findOne({ _id: req.params.id, status: 'IN_PROGRESS' });
    if (!current) throw new ApiError(409, 'يمكن إنهاء الطلب الجاري تنفيذه فقط');
    let attachment = null;
    if (req.file) {
      attachment = await saveResultPdf({ file: req.file, docType: resultDocType, request: current, user: req.user, title: resultTitle(current) });
    } else if (!current.doctor && result) {
      // مريض خارجي: لا طبيب يستلم النتيجة، فتُحوَّل الكتابة إلى مستند PDF عند الاستقبال للطباعة
      attachment = await saveResultTextDocument({ docType: resultDocType, request: current, result, title: resultTitle(current), user: req.user });
    }
    const request = await Model.findOneAndUpdate(
      { _id: req.params.id, status: 'IN_PROGRESS' },
      { status: 'COMPLETED', ...(result ? { result } : {}), ...(attachment ? { resultAttachment: attachment._id } : {}), completedAt: new Date() },
      { new: true }
    );
    if (!request) throw new ApiError(409, 'يمكن إنهاء الطلب الجاري تنفيذه فقط');
    await audit(req, `${auditPrefix}_RESULT_ADDED`, Model.modelName, request._id, { hasFile: Boolean(attachment) });
    await syncWalkInVisit(request.visit);
    emit(request);
    res.json({ success: true, data: await populate(Model.findById(request._id)) });
  });

  const requestsForVisit = asyncHandler(async (req, res) => {
    if (req.user.role === 'DOCTOR') {
      const visit = await Visit.findById(req.params.visitId);
      if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
      assertOwnsVisit(visit, req.user);
    }
    const statuses = visibleStatuses(req.user.role);
    const filter = { visit: req.params.visitId, ...(statuses ? { status: { $in: statuses } } : {}) };
    res.json({ success: true, data: await populate(Model.find(filter).sort({ requestedAt: -1 })) });
  });

  const requestsForPatient = asyncHandler(async (req, res) => {
    await assertTreatingDoctor(req.params.patientId, req.user);
    const statuses = visibleStatuses(req.user.role);
    const filter = { patient: req.params.patientId, ...(statuses ? { status: { $in: statuses } } : {}) };
    res.json({ success: true, data: await populate(Model.find(filter).sort({ requestedAt: -1 })) });
  });

  return { list, dashboard, start, complete, requestsForVisit, requestsForPatient };
}

export { OPEN_STATUS };
