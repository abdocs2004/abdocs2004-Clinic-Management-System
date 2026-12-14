import { resolvePatientDiscount, discountSnapshot } from './patientDiscountService.js';
import MedicalServiceOrder from '../models/MedicalServiceOrder.js';
import LabRequest from '../models/LabRequest.js';
import RadiologyRequest from '../models/RadiologyRequest.js';
import Service from '../models/Service.js';
import Visit, { WALK_IN_TYPES } from '../models/Visit.js';
import Patient from '../models/Patient.js';
import Invoice from '../models/Invoice.js';
import { DEPARTMENTS } from '../config/medicalOrders.js';
import { recalculateTotals, issueInvoice, voidInvoice } from './invoiceService.js';
import { emitStaffEvent } from './realtimeHub.js';
import { round2, toCents, fromCents } from '../utils/money.js';
import { nextQueueNumber } from '../utils/serial.js';
import { getOrCreateDailyDrawer } from './shiftService.js';
import { applyPayments, normalizePaymentParts, sumPartsCents } from './paymentService.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

const MODEL_BY_DEPT = { LAB: LabRequest, RADIOLOGY: RadiologyRequest };
export const requestModelFor = (department) => MODEL_BY_DEPT[department];

const POPULATE_ORDER = (q) => q
  .populate('patient', 'serialNumber fullName age phone')
  .populate('doctor', 'name')
  .populate('visit', 'queueNumber visitDate status');

function notify(order, extra = {}) {
  emitStaffEvent({ type: 'medicalOrders.changed', visitId: String(order.visit), orderId: String(order._id), status: order.status, ...extra });
}
function notifyDepartments(items) {
  const depts = new Set(items.map((i) => i.department));
  if (depts.has('LAB')) emitStaffEvent({ type: 'lab.changed' });
  if (depts.has('RADIOLOGY')) emitStaffEvent({ type: 'radiology.changed' });
}

// ---------------------------------------------------------------- مسودة الدكتور

/** يحوّل اختيارات الدكتور إلى عناصر موثوقة من الكتالوج (لا أسعار ولا أسماء من الواجهة). */
async function resolveItems(rawItems) {
  const ids = [...new Set(rawItems.map((i) => String(i.serviceId)))];
  const services = await Service.find({ _id: { $in: ids }, category: { $in: DEPARTMENTS } })
    .populate('medicalCategory', 'nameAr')
    .lean();
  const byId = new Map(services.map((s) => [String(s._id), s]));
  const seen = new Set();
  const items = [];
  for (const raw of rawItems) {
    const svc = byId.get(String(raw.serviceId));
    if (!svc) throw new ApiError(400, 'خدمة غير موجودة في كتالوج المعمل/الأشعة');
    if (!svc.active) throw new ApiError(400, `الخدمة "${svc.nameAr}" موقوفة ولا يمكن طلبها`);
    const key = `${svc._id}|${raw.options?.bodyPart || ''}|${raw.options?.contrast || ''}`;
    if (seen.has(key)) continue; // نفس الخدمة والخيارات مرة واحدة
    seen.add(key);
    const options = {};
    if (svc.category === 'RADIOLOGY') {
      const o = raw.options || {};
      const bodyPart = o.bodyPart || svc.attributes?.bodyPart;
      if (bodyPart) options.bodyPart = bodyPart;
      if (o.views || svc.attributes?.views) options.views = o.views || svc.attributes.views;
      if (o.contrast || svc.attributes?.contrast) options.contrast = o.contrast || svc.attributes.contrast;
    }
    if (raw.options?.notes) options.notes = raw.options.notes;
    items.push({
      service: svc._id,
      serviceCode: svc.code,
      serviceName: svc.nameAr,
      department: svc.category,
      categoryName: svc.medicalCategory?.nameAr || '',
      options,
      price: svc.defaultPrice,
    });
  }
  return items;
}

async function currentVisitForDoctor(visitId, doctor) {
  const visit = await Visit.findOne({ _id: visitId, doctor: doctor._id, status: 'IN_CONSULTATION' }).lean();
  if (!visit) throw new ApiError(409, 'يمكن طلب الخدمات الطبية للمريض الذي تفحصه حاليًا فقط');
  return visit;
}

export async function getDraft(visitId, doctor) {
  const visit = await Visit.findById(visitId).lean();
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  if (doctor.role === 'DOCTOR' && String(visit.doctor) !== String(doctor._id)) throw new ApiError(403, 'غير مصرح');
  return MedicalServiceOrder.findOne({ visit: visitId, status: 'DRAFT' }).lean();
}

/** يستبدل مسودة الزيارة بالقائمة المرسلة (idempotent: لا تكرار مهما تكرر الطلب). */
export async function saveDraft(visitId, doctor, { items: rawItems = [], priority = false, clinicalNotes }) {
  const visit = await currentVisitForDoctor(visitId, doctor);
  if (!rawItems.length) {
    await MedicalServiceOrder.deleteOne({ visit: visit._id, status: 'DRAFT' });
    return null;
  }
  const items = (await resolveItems(rawItems)).map(({ price, ...rest }) => rest);
  const update = {
    $set: { items, priority: Boolean(priority), clinicalNotes: clinicalNotes || undefined },
    $setOnInsert: { patient: visit.patient, visit: visit._id, doctor: doctor._id, specialty: visit.specialty, status: 'DRAFT' },
  };
  let order;
  try {
    order = await MedicalServiceOrder.findOneAndUpdate({ visit: visit._id, status: 'DRAFT' }, update, { new: true, upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    order = await MedicalServiceOrder.findOneAndUpdate({ visit: visit._id, status: 'DRAFT' }, update, { new: true });
  }
  return order;
}

// ---------------------------------------------------------------- الإرسال للاستقبال

/** ينشئ سجلات التنفيذ (PENDING_PAYMENT) لكل عنصر؛ آمن للتكرار لأن _id السجل = _id العنصر. */
async function materializeItems(order) {
  const base = {
    patient: order.patient, visit: order.visit, doctor: order.doctor, specialty: order.specialty,
    order: order._id, priority: order.priority, clinicalNotes: order.clinicalNotes,
    status: 'PENDING_PAYMENT', requestedAt: order.submittedAt || new Date(),
  };
  for (const item of order.items) {
    const common = {
      ...base, service: item.service, serviceCode: item.serviceCode, serviceName: item.serviceName, categoryName: item.categoryName,
    };
    const doc = item.department === 'LAB'
      ? { ...common, testType: item.serviceName, reason: item.options?.notes }
      : {
        ...common, examType: item.categoryName || item.serviceName, bodyPart: item.options?.bodyPart || '',
        options: { views: item.options?.views, contrast: item.options?.contrast, notes: item.options?.notes },
      };
    await requestModelFor(item.department).updateOne({ _id: item._id }, { $setOnInsert: doc }, { upsert: true });
  }
}

/** عند اعتماد الدكتور للكشف: المسودة → SUBMITTED + سجلات تنفيذ بانتظار الدفع. */
export async function submitDraft(visitId, actor) {
  const order = await MedicalServiceOrder.findOneAndUpdate(
    { visit: visitId, status: 'DRAFT' },
    { status: 'SUBMITTED', submittedAt: new Date() },
    { new: true }
  );
  if (!order) return null; // لا مسودة (أو أُرسلت من قبل): لا تكرار
  try {
    await materializeItems(order);
  } catch (err) {
    // تراجع كامل ليستطيع الدكتور إعادة المحاولة
    await MedicalServiceOrder.updateOne({ _id: order._id }, { status: 'DRAFT', $unset: { submittedAt: 1 } });
    await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).deleteMany({ order: order._id, status: 'PENDING_PAYMENT' })));
    throw err;
  }
  await audit({ user: actor }, 'MEDICAL_ORDER_SUBMITTED', 'MedicalServiceOrder', order._id, { items: order.items.length });
  notify(order);
  return order;
}

/** مسودات زيارات انتهى كشفها دون إرسال (فشل عابر) تُرسل تلقائيًا. */
async function submitOrphanDrafts() {
  const drafts = await MedicalServiceOrder.find({ status: 'DRAFT' }).select('visit doctor').lean();
  if (!drafts.length) return;
  const open = new Set((await Visit.find({ _id: { $in: drafts.map((d) => d.visit) }, status: 'IN_CONSULTATION' }).select('_id').lean()).map((v) => String(v._id)));
  for (const d of drafts) {
    if (!open.has(String(d.visit))) await submitDraft(d.visit, { _id: d.doctor }).catch((e) => console.error('orphan draft submit failed:', e.message));
  }
}

// ---------------------------------------------------------------- الاستقبال والفاتورة

async function catalogPrices(order) {
  const svcs = await Service.find({ _id: { $in: order.items.map((i) => i.service) } }).select('defaultPrice').lean();
  return new Map(svcs.map((s) => [String(s._id), round2(s.defaultPrice)]));
}

function activeItems(order, cancelledIds) {
  return order.items.filter((i) => !cancelledIds.has(String(i._id)));
}

async function cancelledItemIds(orderIds) {
  const [labs, rads] = await Promise.all([
    LabRequest.find({ order: { $in: orderIds }, status: 'CANCELLED' }).select('_id').lean(),
    RadiologyRequest.find({ order: { $in: orderIds }, status: 'CANCELLED' }).select('_id').lean(),
  ]);
  return new Set([...labs, ...rads].map((r) => String(r._id)));
}

/** الطلبات بانتظار الدفع: السعر المعروض من الكتالوج (أو من الفاتورة بعد إصدارها). */
export async function listPendingPayment() {
  await reconcilePaidOrders();
  await submitOrphanDrafts();
  const orders = await POPULATE_ORDER(MedicalServiceOrder.find({ status: { $in: ['SUBMITTED', 'INVOICED'] } }).sort({ submittedAt: 1 })).lean();
  if (!orders.length) return [];
  const cancelled = await cancelledItemIds(orders.map((o) => o._id));
  const invoices = await Invoice.find({ _id: { $in: orders.map((o) => o.invoice).filter(Boolean) } })
    .select('number status total paidTotal balance lines').lean();
  const invById = new Map(invoices.map((i) => [String(i._id), i]));

  const result = [];
  for (const order of orders) {
    const invoice = order.invoice ? invById.get(String(order.invoice)) : null;
    const prices = invoice ? null : await catalogPrices(order);
    const items = activeItems(order, cancelled).map((i) => {
      const line = invoice?.lines.find((l) => String(l.source?.id) === String(i._id));
      return {
        _id: i._id, serviceCode: i.serviceCode, serviceName: i.serviceName, department: i.department,
        categoryName: i.categoryName, options: i.options,
        price: line ? line.net : prices.get(String(i.service)) ?? 0,
      };
    });
    if (!items.length) continue;
    result.push({
      _id: order._id, status: order.status, patient: order.patient, doctor: order.doctor, visit: order.visit,
      priority: order.priority, submittedAt: order.submittedAt, items,
      total: round2(items.reduce((s, i) => s + i.price, 0)),
      invoice: invoice ? { _id: invoice._id, number: invoice.number, status: invoice.status, total: invoice.total, balance: invoice.balance } : null,
    });
  }
  return result;
}

/** يصدر فاتورة واحدة للأمر بأسعار الكتالوج الحالية (تُثبَّت في الفاتورة). */
export async function issueOrderInvoice(orderId, user) {
  const order = await MedicalServiceOrder.findById(orderId);
  if (!order) throw new ApiError(404, 'الأمر غير موجود');
  if (order.invoice) return Invoice.findById(order.invoice); // موجودة: لا فاتورة ثانية
  if (order.status !== 'SUBMITTED') throw new ApiError(409, 'لا يمكن إصدار فاتورة لهذا الأمر في حالته الحالية');

  const claimed = await MedicalServiceOrder.findOneAndUpdate(
    { _id: orderId, status: 'SUBMITTED', invoice: null },
    { status: 'INVOICED', invoicedAt: new Date() },
    { new: true }
  );
  if (!claimed) {
    const again = await MedicalServiceOrder.findById(orderId).lean();
    if (again?.invoice) return Invoice.findById(again.invoice);
    throw new ApiError(409, 'يجري إصدار فاتورة لهذا الأمر؛ أعد المحاولة');
  }

  let inv;
  try {
    const cancelled = await cancelledItemIds([claimed._id]);
    const items = activeItems(claimed, cancelled);
    if (!items.length) throw new ApiError(409, 'جميع خدمات الأمر ملغاة');
    const prices = await catalogPrices(claimed);
    const lines = items.map((it, idx) => {
      const price = prices.get(String(it.service)) ?? 0;
      return {
        lineNo: idx + 1, serviceCode: it.serviceCode, description: it.serviceName, category: it.department,
        quantity: 1, unitPrice: price, lineTotal: price, discountAllocated: 0, net: price,
        orderedBy: claimed.doctor, source: { type: 'MEDICAL_ORDER_ITEM', id: it._id },
      };
    });
    const patientDiscount = discountSnapshot(await resolvePatientDiscount(claimed.patient));
    inv = new Invoice({ patient: claimed.patient, visit: claimed.visit, status: 'DRAFT', lines, createdBy: user._id, ...(patientDiscount ? { patientDiscount } : {}) });
    recalculateTotals(inv);
    await inv.save();
    await MedicalServiceOrder.updateOne({ _id: claimed._id }, { invoice: inv._id });
    inv = await issueInvoice(inv._id, user);
    const ids = items.map((i) => i._id);
    await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).updateMany({ _id: { $in: ids } }, { invoice: inv._id })));
  } catch (err) {
    // تراجع: الأمر يعود لانتظار الفاتورة ولا تبقى مسودة يتيمة
    if (inv?._id) await Invoice.deleteOne({ _id: inv._id, status: 'DRAFT' }).catch(() => {});
    await MedicalServiceOrder.updateOne({ _id: claimed._id }, { status: 'SUBMITTED', invoice: null, $unset: { invoicedAt: 1 } });
    throw err;
  }
  await audit({ user }, 'MEDICAL_ORDER_INVOICED', 'MedicalServiceOrder', claimed._id, { invoice: String(inv._id), total: inv.total });
  notify(claimed, { invoiceId: String(inv._id) });
  if (inv.status === 'PAID') await onInvoicePaid(inv._id); // إجمالي صفر
  return inv;
}

// ---------------------------------------------------------------- الدفع → ظهور الطلب للقسم

/** يُستدعى بعد اكتمال سداد فاتورة: عناصر أمر الخدمات تصبح PAID وتظهر للمعمل/الأشعة. idempotent. */
export async function onInvoicePaid(invoiceId) {
  const order = await MedicalServiceOrder.findOneAndUpdate(
    { invoice: invoiceId, status: 'INVOICED' },
    { status: 'PAID', paidAt: new Date() },
    { new: true }
  );
  if (!order) return null;
  const ids = order.items.map((i) => i._id);
  const now = new Date();
  await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).updateMany(
    { _id: { $in: ids }, status: 'PENDING_PAYMENT' }, { status: 'PAID', paidAt: now }
  )));
  await audit(null, 'MEDICAL_ORDER_PAID', 'MedicalServiceOrder', order._id, { invoice: String(invoiceId) });
  notify(order);
  notifyDepartments(order.items);
  return order;
}

/** حماية إضافية: أي أمر فاتورته مدفوعة ولم يُحدَّث (فشل عابر) يُصلَح تلقائيًا. */
export async function reconcilePaidOrders() {
  const pending = await MedicalServiceOrder.find({ status: 'INVOICED', invoice: { $ne: null } }).select('invoice').lean();
  if (!pending.length) return;
  const paid = await Invoice.find({ _id: { $in: pending.map((o) => o.invoice) }, status: 'PAID' }).select('_id').lean();
  for (const inv of paid) await onInvoicePaid(inv._id);
}

/** إلغاء فاتورة أمر غير مدفوع: يعود الأمر لانتظار إصدار فاتورة جديدة. */
export async function onInvoiceVoided(invoiceId) {
  const order = await MedicalServiceOrder.findOneAndUpdate(
    { invoice: invoiceId, status: 'INVOICED' },
    { status: 'SUBMITTED', invoice: null, $unset: { invoicedAt: 1 } },
    { new: true }
  );
  if (!order) return;
  await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).updateMany({ order: order._id }, { $unset: { invoice: 1 } })));
  notify(order);
}

// ---------------------------------------------------------------- الإلغاء

/**
 * إلغاء خدمة واحدة. قبل الدفع: مباشرة (ويُلغى بندها من فاتورة غير مدفوعة بإلغائها وإعادة إصدارها).
 * بعد الدفع وقبل التنفيذ: يشترط أن يكون المبلغ قد استُرد فعليًا من الفاتورة (مسار الاسترداد المالي المعتمد).
 */
export async function cancelOrderItem(department, itemId, reason, user) {
  const Model = requestModelFor(department);
  const request = await Model.findById(itemId);
  if (!request || !request.order) throw new ApiError(404, 'الطلب غير موجود');
  if (!['PENDING_PAYMENT', 'PAID'].includes(request.status)) {
    throw new ApiError(409, 'لا يمكن إلغاء خدمة بدأ تنفيذها أو اكتملت');
  }
  if (request.status === 'PAID') {
    const inv = await Invoice.findById(request.invoice).select('lines refundedTotal').lean();
    const line = inv?.lines.find((l) => String(l.source?.id) === String(request._id));
    const alreadyCancelled = await Model.find({ invoice: request.invoice, status: 'CANCELLED' }).select('_id').lean();
    const cancelledNet = (inv?.lines || [])
      .filter((l) => alreadyCancelled.some((c) => String(c._id) === String(l.source?.id)))
      .reduce((s, l) => s + toCents(l.net), 0);
    if (!line || toCents(inv.refundedTotal || 0) < cancelledNet + toCents(line.net)) {
      throw new ApiError(409, 'سجّل استرداد قيمة هذه الخدمة من الفاتورة أولًا ثم ألغِ الطلب');
    }
  } else if (request.invoice) {
    // فاتورة صادرة غير مدفوعة تحوي الخدمة: تُلغى لتُصدر من جديد بدونها
    const inv = await Invoice.findById(request.invoice).select('status paidTotal').lean();
    if (inv && inv.status !== 'VOID' && toCents(inv.paidTotal || 0) > 0) {
      throw new ApiError(409, 'الفاتورة عليها مدفوعات جزئية؛ استردها أولًا');
    }
    if (inv && inv.status !== 'VOID') {
      await voidInvoice(request.invoice, `إلغاء خدمة: ${reason}`, user); // يعيد الأمر لانتظار فاتورة جديدة
    }
  }
  request.status = 'CANCELLED';
  request.cancelledAt = new Date();
  request.cancelReason = reason;
  await request.save();
  await audit({ user }, 'MEDICAL_ORDER_ITEM_CANCELLED', department, request._id, { reason });
  emitStaffEvent({ type: 'medicalOrders.changed', visitId: String(request.visit) });
  notifyDepartments([{ department }]);
  await syncWalkInVisit(request.visit);
  return request;
}

export async function ordersForVisit(visitId, user) {
  const visit = await Visit.findById(visitId).lean();
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  if (user.role === 'DOCTOR' && String(visit.doctor) !== String(user._id)) throw new ApiError(403, 'غير مصرح');
  const orders = await MedicalServiceOrder.find({ visit: visitId }).sort({ createdAt: -1 }).lean();
  const [labs, rads] = await Promise.all([
    LabRequest.find({ visit: visitId }).select('status serviceName serviceCode').lean(),
    RadiologyRequest.find({ visit: visitId }).select('status serviceName serviceCode').lean(),
  ]);
  const statusById = new Map([...labs, ...rads].map((r) => [String(r._id), r.status]));
  return orders.map((o) => ({ ...o, items: o.items.map((i) => ({ ...i, status: statusById.get(String(i._id)) || null })) }));
}


// ---------------------------------------------------------------- مريض خارجي (تحاليل/أشعة بدون كشف)

const WALK_IN_VISIT_DONE = ['COMPLETED', 'CANCELLED'];

/**
 * تسجيل مريض خارجي: زيارة (LAB/RADIOLOGY) بلا تخصص ولا طبيب + أمر خدمات + فاتورة + دفع كامل.
 * الأسعار من الكتالوج فقط. عند أي فشل قبل اكتمال الدفع يُتراجع عن كل شيء.
 */
export async function createWalkInOrder({ patientId, department, items: rawItems, payments, priority = false, notes = '' }, user) {
  if (!DEPARTMENTS.includes(department)) throw new ApiError(400, 'اختر تحاليل أو أشعة');
  const patient = await Patient.findOne({ _id: patientId, active: true }).select('_id').lean();
  if (!patient) throw new ApiError(404, 'المريض غير موجود أو غير فعّال');
  if (!rawItems?.length) throw new ApiError(400, 'اختر خدمة واحدة على الأقل');

  const items = await resolveItems(rawItems);
  if (items.some((i) => i.department !== department)) throw new ApiError(400, department === 'LAB' ? 'الزيارة للتحاليل فقط' : 'الزيارة للأشعة فقط');
  const totalCents = items.reduce((sum, i) => sum + toCents(i.price || 0), 0);

  let parts = [];
  if (totalCents > 0) {
    await getOrCreateDailyDrawer(user);
    parts = normalizePaymentParts(payments || []);
    if (sumPartsCents(parts) !== totalCents) throw new ApiError(400, `يجب أن يساوي مجموع الدفعات المبلغ المطلوب (${fromCents(totalCents)})`);
  }

  const queueNumber = await nextQueueNumber(department);
  const visit = await Visit.create({
    patient: patient._id, visitType: department, priority: Boolean(priority), receptionistNotes: notes,
    queueNumber, registeredBy: user._id, queuedAt: new Date(), status: 'WAITING',
  });
  let order; let invoice; let paid = [];
  try {
    order = await MedicalServiceOrder.create({
      patient: patient._id, visit: visit._id, source: 'WALK_IN', status: 'SUBMITTED', submittedAt: new Date(),
      priority: Boolean(priority), items: items.map(({ price, ...rest }) => rest),
    });
    await materializeItems(order);
    invoice = await issueOrderInvoice(order._id, user);
    if (totalCents > 0 && invoice.status !== 'PAID') {
      const result = await applyPayments(invoice._id, parts, user, { requireFull: true });
      paid = result.payments;
      invoice = result.invoice;
    }
    await onInvoicePaid(invoice._id);
    await Visit.updateOne({ _id: visit._id }, { invoice: invoice._id });
  } catch (err) {
    if (!paid.length) {
      const ids = order ? order.items.map((i) => i._id) : [];
      await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).deleteMany({ _id: { $in: ids }, status: { $in: ['PENDING_PAYMENT'] } })));
      if (order) await MedicalServiceOrder.deleteOne({ _id: order._id, status: { $in: ['SUBMITTED', 'INVOICED'] } });
      await Invoice.deleteMany({ visit: visit._id, paidTotal: 0, status: { $in: ['DRAFT', 'ISSUED'] } }).catch(() => {});
      await Visit.deleteOne({ _id: visit._id });
    }
    throw err;
  }
  await audit({ user }, 'WALK_IN_VISIT_CREATED', 'Visit', visit._id, { department, total: fromCents(totalCents), invoice: invoice.number });
  emitStaffEvent({ type: 'queue.changed', visitId: String(visit._id), status: 'WAITING' });
  return { visit: await Visit.findById(visit._id).populate('patient', 'serialNumber fullName age gender phone'), invoice, payments: paid, order };
}

/** عند انتهاء/إلغاء كل بنود زيارة خارجية تُقفل الزيارة تلقائيًا. */
export async function syncWalkInVisit(visitId) {
  const visit = await Visit.findById(visitId).select('visitType status').lean();
  if (!visit || !WALK_IN_TYPES.includes(visit.visitType) || WALK_IN_VISIT_DONE.includes(visit.status)) return;
  const open = await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).countDocuments({ visit: visitId, status: { $in: ['PENDING_PAYMENT', 'PAID', 'IN_PROGRESS'] } })));
  if (open.some((n) => n > 0)) return;
  const done = await Promise.all(DEPARTMENTS.map((d) => requestModelFor(d).countDocuments({ visit: visitId, status: 'COMPLETED' })));
  await Visit.updateOne({ _id: visitId, status: { $nin: WALK_IN_VISIT_DONE } }, { status: done.some((n) => n > 0) ? 'COMPLETED' : 'CANCELLED', completedAt: new Date() });
  emitStaffEvent({ type: 'queue.changed', visitId: String(visitId), status: 'COMPLETED' });
}
