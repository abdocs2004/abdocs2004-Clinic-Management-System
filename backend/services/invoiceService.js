import Invoice from '../models/Invoice.js';
import Visit from '../models/Visit.js';
import Patient from '../models/Patient.js';
import Service from '../models/Service.js';
import ToothEntry from '../models/ToothEntry.js';
import TreatmentPlanItem from '../models/TreatmentPlanItem.js';
import DentalProcedure from '../models/DentalProcedure.js';
import BilledSource from '../models/BilledSource.js';
import DayClosing from '../models/DayClosing.js';
import { getBillingConfig, resolveConsultationPrice } from './serviceCatalogService.js';
import { emitStaffEvent } from './realtimeHub.js';
import { allocateProportionally, fromCents, toCents } from '../utils/money.js';
import { nextNumber } from '../utils/serial.js';
import { dayKey } from '../utils/clock.js';
import { PERMISSIONS } from '../config/permissions.js';
import { audit } from '../utils/audit.js';
import { resolvePatientDiscount, discountSnapshot } from './patientDiscountService.js';
import { ApiError } from '../utils/apiError.js';

function hasPermission(user, perm) {
  const roles = PERMISSIONS[perm] || [];
  return roles.includes(user?.role);
}

export function recalculateTotals(invoice) {
  const lines = invoice.lines || [];
  const lineTotalCents = lines.map((l) => {
    const qty = Math.max(1, Number(l.quantity || 1));
    const unitCents = toCents(l.unitPrice || 0);
    const ltCents = unitCents * qty;
    l.lineTotal = fromCents(ltCents);
    return ltCents;
  });

  const subtotalCents = lineTotalCents.reduce((s, c) => s + c, 0);

  // خصم المريض الدائم (إدارة/قريب دكتور/قريب موظف): يُطبّق على كل البنود، ثم يُحسب أي خصم
  // إضافي على ما تبقّى بعده.
  const referralPct = Math.min(100, Math.max(0, Number(invoice.patientDiscount?.percent || invoice.referral?.percent || 0)));
  const referralCents = lines.map((l, idx) =>
    referralPct > 0 ? Math.round((lineTotalCents[idx] * referralPct) / 100) : 0
  );
  const referralTotalCents = referralCents.reduce((s, c) => s + c, 0);
  const afterReferralCents = lineTotalCents.map((c, idx) => c - referralCents[idx]);
  const baseCents = subtotalCents - referralTotalCents;

  let extraDiscountCents = 0;
  if (invoice.discount && Number(invoice.discount.value || 0) > 0 && baseCents > 0) {
    if (invoice.discount.type === 'PERCENT') {
      const pct = Math.min(100, Math.max(0, Number(invoice.discount.value)));
      extraDiscountCents = Math.round((baseCents * pct) / 100);
    } else {
      extraDiscountCents = Math.min(baseCents, Math.max(0, toCents(invoice.discount.value)));
    }
  }
  const discountTotalCents = referralTotalCents + extraDiscountCents;

  const allocated = allocateProportionally(extraDiscountCents, afterReferralCents);
  lines.forEach((l, idx) => {
    const lineDiscount = (allocated[idx] || 0) + referralCents[idx];
    l.lineNo = idx + 1;
    l.discountAllocated = fromCents(lineDiscount);
    l.net = fromCents(lineTotalCents[idx] - lineDiscount);
  });

  const totalCents = Math.max(0, subtotalCents - discountTotalCents);
  const paidCents = toCents(invoice.paidTotal || 0);
  const refundedCents = toCents(invoice.refundedTotal || 0);

  invoice.subtotal = fromCents(subtotalCents);
  invoice.referralDiscountTotal = fromCents(referralTotalCents);
  invoice.discountTotal = fromCents(discountTotalCents);
  invoice.total = fromCents(totalCents);
  invoice.balance = fromCents(totalCents - paidCents + refundedCents);
  return invoice;
}

async function assertInvoiceDayOpen(invoice) {
  if (invoice.status === 'ISSUED' && invoice.issuedAt) {
    const dk = dayKey(new Date(invoice.issuedAt));
    const closed = await DayClosing.exists({ dayKey: dk, status: 'CLOSED' });
    if (closed) {
      throw Object.assign(
        new ApiError(409, `اليوم (${dk}) مُقفل محاسبيًا ولا يمكن تعديل أو إلغاء فواتيره`),
        { code: 'DAY_CLOSED' }
      );
    }
  }
}

function assertEditableInvoice(invoice) {
  if (!invoice) throw new ApiError(404, 'الفاتورة غير موجودة');
  if (invoice.status === 'VOID' || invoice.status === 'PAID') {
    throw new ApiError(409, 'لا يمكن تعديل فاتورة مدفوعة أو ملغاة');
  }
  if (invoice.status === 'ISSUED' && toCents(invoice.paidTotal || 0) > 0) {
    throw new ApiError(409, 'لا يمكن تعديل فاتورة بعد تسجيل مدفوعات عليها؛ أنشئ فاتورة إضافية للزيارة');
  }
}

// يُنشئ فاتورة الزيارة. نوع بند الكشف (كشف / إعادة كشف) يتبع نوع الزيارة
// المسجَّل عند الاستقبال وفق قواعد كتالوج الخدمات.
// خصم المريض الدائم يُحدَّد تلقائيًا من patientDiscountService.
export async function createInvoiceForVisit(visitId, user, options = {}) {
  const visit = await Visit.findById(visitId).lean();
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  if (visit.status === 'CANCELLED') {
    throw new ApiError(409, 'لا يمكن إنشاء فاتورة لزيارة ملغاة');
  }

  // فواتير طلبات المعمل/الأشعة منفصلة ولا تمنع إنشاء فاتورة الكشف
  const existingNonVoid = await Invoice.exists({ visit: visit._id, status: { $ne: 'VOID' }, 'lines.source.type': { $ne: 'MEDICAL_ORDER_ITEM' } });
  const warnings = [];
  const lines = [];

  if (!existingNonVoid) {
    const cat = visit.visitType === 'FOLLOW_UP' ? 'FOLLOW_UP' : 'CONSULTATION';
    const { service, price } = await resolveConsultationPrice(visit.doctor, visit.specialty, cat);
    if (service) {
      if (price === 0) {
        warnings.push(`سعر خدمة "${service.nameAr}" هو 0؛ يرجى تحديد السعر من الكتالوج`);
      }
      lines.push({
        lineNo: 1,
        serviceCode: service.code,
        description: service.nameAr,
        category: service.category,
        quantity: 1,
        unitPrice: price,
        lineTotal: price,
        discountAllocated: 0,
        net: price,
        orderedBy: visit.doctor,
        performedBy: visit.doctor,
        source: { type: 'VISIT_CONSULTATION', id: visit._id },
      });
    }
  }

  const patientDiscount = discountSnapshot(await resolvePatientDiscount(visit.patient));
  const inv = new Invoice({
    patient: visit.patient,
    visit: visit._id,
    status: 'DRAFT',
    lines,
    createdBy: user._id,
    ...(patientDiscount ? { patientDiscount } : {}),
  });
  recalculateTotals(inv);
  await inv.save();

  await audit(user, 'INVOICE_CREATED', 'Invoice', inv._id, {
    visitId: String(visit._id),
    total: inv.total,
  });
  emitStaffEvent({ type: 'billing.changed', visitId: String(visit._id), invoiceId: String(inv._id) });

  return { invoice: inv, warnings };
}

export async function createManualInvoice(patientId, user) {
  const exists = await Patient.exists({ _id: patientId });
  if (!exists) throw new ApiError(404, 'المريض غير موجود');

  const patientDiscount = discountSnapshot(await resolvePatientDiscount(patientId));
  const inv = new Invoice({
    patient: patientId,
    status: 'DRAFT',
    lines: [],
    createdBy: user._id,
    ...(patientDiscount ? { patientDiscount } : {}),
  });
  recalculateTotals(inv);
  await inv.save();

  await audit(user, 'INVOICE_CREATED', 'Invoice', inv._id, { manual: true });
  emitStaffEvent({ type: 'billing.changed', invoiceId: String(inv._id) });
  return inv;
}

export async function addInvoiceLine(invoiceId, payload, user) {
  const inv = await Invoice.findById(invoiceId);
  assertEditableInvoice(inv);
  await assertInvoiceDayOpen(inv);
  if (inv.lines.length >= 50) {
    throw new ApiError(400, 'الحد الأقصى لبنود الفاتورة هو 50 بندًا');
  }

  let serviceCode = payload.serviceCode || 'OTHER';
  let description = payload.description;
  let category = payload.category || 'OTHER';
  let catalogPrice = 0;

  if (payload.serviceId) {
    const svc = await Service.findById(payload.serviceId).lean();
    if (!svc || !svc.active) throw new ApiError(400, 'الخدمة غير موجودة أو معطّلة');
    serviceCode = svc.code;
    description = description || svc.nameAr;
    category = svc.category;
    catalogPrice = svc.defaultPrice;
  }

  let unitPrice = payload.unitPrice !== undefined ? Number(payload.unitPrice) : catalogPrice;
  if (payload.serviceId && payload.unitPrice !== undefined && toCents(unitPrice) !== toCents(catalogPrice)) {
    if (!hasPermission(user, 'invoices:override-price')) {
      throw new ApiError(403, 'غير مصرح لك بتعديل سعر الخدمة يدويًا');
    }
    if (!payload.notes || String(payload.notes).trim().length < 2) {
      throw new ApiError(400, 'تعديل السعر يدويًا يتطلب ذكر السبب في الملاحظات');
    }
  }

  inv.lines.push({
    lineNo: inv.lines.length + 1,
    serviceCode,
    description,
    category,
    quantity: Number(payload.quantity || 1),
    unitPrice: fromCents(toCents(unitPrice)),
    lineTotal: 0,
    discountAllocated: 0,
    net: 0,
    orderedBy: payload.orderedBy || undefined,
    performedBy: payload.performedBy || undefined,
    source: { type: 'MANUAL', id: null },
    notes: payload.notes || undefined,
  });

  recalculateTotals(inv);
  await inv.save();
  await audit(user, 'INVOICE_UPDATED', 'Invoice', inv._id, { total: inv.total, lines: inv.lines.length });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  return inv;
}

export async function updateInvoiceLine(invoiceId, lineId, payload, user) {
  const inv = await Invoice.findById(invoiceId);
  assertEditableInvoice(inv);
  await assertInvoiceDayOpen(inv);
  const line = inv.lines.id(lineId);
  if (!line) throw new ApiError(404, 'البند غير موجود');

  if (payload.quantity !== undefined) line.quantity = Number(payload.quantity);
  if (payload.unitPrice !== undefined && toCents(payload.unitPrice) !== toCents(line.unitPrice)) {
    if (!hasPermission(user, 'invoices:override-price')) {
      throw new ApiError(403, 'غير مصرح لك بتعديل السعر يدويًا');
    }
    if (!payload.notes && !line.notes) {
      throw new ApiError(400, 'تعديل السعر يدويًا يتطلب ذكر السبب في الملاحظات');
    }
    line.unitPrice = fromCents(toCents(payload.unitPrice));
  }
  if (payload.notes !== undefined) line.notes = payload.notes;

  recalculateTotals(inv);
  await inv.save();
  await audit(user, 'INVOICE_UPDATED', 'Invoice', inv._id, { total: inv.total });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  return inv;
}

export async function removeInvoiceLine(invoiceId, lineId, user) {
  const inv = await Invoice.findById(invoiceId);
  assertEditableInvoice(inv);
  await assertInvoiceDayOpen(inv);
  const line = inv.lines.id(lineId);
  if (!line) throw new ApiError(404, 'البند غير موجود');
  const srcType = line.source?.type;
  const srcId = line.source?.id;
  line.deleteOne();
  recalculateTotals(inv);
  await inv.save();
  if (srcType === 'DENTAL_ENTRY' && srcId) {
    await BilledSource.updateOne({ sourceType: 'DENTAL_ENTRY', sourceId: srcId, active: true }, { $set: { active: false } });
  }
  await audit(user, 'INVOICE_UPDATED', 'Invoice', inv._id, { total: inv.total });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  return inv;
}

export async function pullDentalEntries(invoiceId, visitId, user) {
  const inv = await Invoice.findById(invoiceId);
  assertEditableInvoice(inv);
  await assertInvoiceDayOpen(inv);

  const targetVisitId = visitId || inv.visit;
  if (!targetVisitId) throw new ApiError(400, 'الفاتورة غير مرتبطة بزيارة');

  const entries = await ToothEntry.find({
    visit: targetVisitId,
    isActive: true,
    procedureName: { $exists: true, $ne: null, $ne: '' },
  })
    .select('_id fdi scope procedure procedureCode procedureName doctor planItem')
    .lean();

  if (entries.length === 0) {
    return { invoice: inv, addedCount: 0, skippedCount: 0, warnings: [] };
  }

  const warnings = [];
  let addedCount = 0;
  let skippedCount = 0;
  const insertedSources = [];

  for (const e of entries) {
    if (inv.lines.length >= 50) {
      warnings.push('تم الوصول للحد الأقصى لبنود الفاتورة (50)');
      break;
    }

    let billedDoc;
    try {
      billedDoc = await BilledSource.create({
        sourceType: 'DENTAL_ENTRY',
        sourceId: e._id,
        invoice: inv._id,
        active: true,
      });
      insertedSources.push(billedDoc._id);
    } catch (err) {
      if (err.code === 11000) {
        skippedCount += 1;
        continue;
      }
      throw err;
    }

    let unitPrice = 0;
    if (e.planItem) {
      const pi = await TreatmentPlanItem.findById(e.planItem).select('unitPrice').lean();
      if (pi && pi.unitPrice != null) unitPrice = pi.unitPrice;
    } else if (e.procedure) {
      const dp = await DentalProcedure.findById(e.procedure).select('defaultPrice').lean();
      if (dp && dp.defaultPrice != null) unitPrice = dp.defaultPrice;
    }

    if (unitPrice === 0) {
      warnings.push(`سعر إجراء "${e.procedureName}" هو 0`);
    }

    const description = e.scope === 'MOUTH' || !e.fdi
      ? e.procedureName
      : `${e.procedureName} — سن ${e.fdi}`;

    inv.lines.push({
      lineNo: inv.lines.length + 1,
      serviceCode: e.procedureCode || 'DENTAL',
      description: description.slice(0, 120),
      category: 'DENTAL',
      quantity: 1,
      unitPrice: fromCents(toCents(unitPrice)),
      lineTotal: 0,
      discountAllocated: 0,
      net: 0,
      orderedBy: e.doctor,
      performedBy: e.doctor,
      source: { type: 'DENTAL_ENTRY', id: e._id },
    });
    addedCount += 1;
  }

  if (addedCount > 0) {
    try {
      recalculateTotals(inv);
      await inv.save();
    } catch (saveErr) {
      if (insertedSources.length > 0) {
        await BilledSource.deleteMany({ _id: { $in: insertedSources } }).catch(() => {});
      }
      throw saveErr;
    }
    await audit(user, 'INVOICE_UPDATED', 'Invoice', inv._id, { pulledDental: addedCount, total: inv.total });
    emitStaffEvent({ type: 'billing.changed', visitId: String(targetVisitId), invoiceId: String(inv._id) });
  }

  return { invoice: inv, addedCount, skippedCount, warnings };
}

export async function applyDiscount(invoiceId, { type, value, reason }, user) {
  const inv = await Invoice.findById(invoiceId);
  assertEditableInvoice(inv);
  await assertInvoiceDayOpen(inv);

  // الخصم الإضافي يُحسب بعد خصم التوصية (إن وُجد)
  const subtotalCents = toCents(inv.subtotal || 0) - toCents(inv.referralDiscountTotal || 0);
  let effectivePct = 0;
  if (type === 'PERCENT') {
    if (value < 0 || value > 100) throw new ApiError(400, 'نسبة الخصم يجب أن تكون بين 0 و 100');
    effectivePct = Number(value);
  } else {
    const valCents = toCents(value);
    if (valCents < 0 || valCents > subtotalCents) {
      throw new ApiError(400, 'مبلغ الخصم يجب أن لا يتجاوز المجموع الفرعي');
    }
    effectivePct = subtotalCents > 0 ? (valCents / subtotalCents) * 100 : 0;
  }

  if (!hasPermission(user, 'invoices:approve-discount')) {
    throw Object.assign(
      new ApiError(403, 'الخصم اليدوي الإضافي للمحاسب أو المدير فقط'),
      { code: 'DISCOUNT_NEEDS_APPROVAL' }
    );
  }

  inv.discount = {
    type,
    value: Number(value),
    reason,
    appliedBy: user._id,
  };
  recalculateTotals(inv);
  await inv.save();

  await audit(user, 'DISCOUNT_APPLIED', 'Invoice', inv._id, {
    type,
    discountTotal: inv.discountTotal,
    total: inv.total,
  });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  return inv;
}

export async function issueInvoice(invoiceId, user) {
  const inv = await Invoice.findById(invoiceId);
  if (!inv) throw new ApiError(404, 'الفاتورة غير موجودة');
  if (inv.status !== 'DRAFT') {
    throw new ApiError(409, 'يمكن إصدار الفواتير في حالة المسودة فقط');
  }
  if (!inv.lines || inv.lines.length === 0) {
    throw new ApiError(400, 'يجب إضافة بند واحد على الأقل قبل إصدار الفاتورة');
  }

  recalculateTotals(inv);
  if (!inv.number) {
    inv.number = await nextNumber('invoice');
  }
  inv.issuedAt = new Date();
  inv.issuedBy = user._id;
  inv.status = toCents(inv.total) === 0 ? 'PAID' : 'ISSUED';
  await inv.save();

  await audit(user, 'INVOICE_ISSUED', 'Invoice', inv._id, {
    number: inv.number,
    total: inv.total,
    status: inv.status,
  });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  return inv;
}

export async function voidInvoice(invoiceId, reason, user) {
  const inv = await Invoice.findById(invoiceId);
  if (!inv) throw new ApiError(404, 'الفاتورة غير موجودة');
  if (inv.status === 'VOID') throw new ApiError(409, 'الفاتورة ملغاة بالفعل');
  await assertInvoiceDayOpen(inv);

  const netPaidCents = toCents(inv.paidTotal || 0) - toCents(inv.refundedTotal || 0);
  if (netPaidCents > 0) {
    throw new ApiError(409, 'لا يمكن إلغاء فاتورة بها مدفوعات صافية؛ يلزم استرداد كامل أولًا');
  }

  if (inv.status !== 'DRAFT' && !hasPermission(user, 'invoices:void')) {
    throw new ApiError(403, 'إلغاء الفاتورة الصادرة مسموح للمحاسب والمدير فقط');
  }

  inv.status = 'VOID';
  inv.voidedAt = new Date();
  inv.voidedBy = user._id;
  inv.voidReason = reason;
  await inv.save();
  await BilledSource.updateMany({ invoice: inv._id, active: true }, { $set: { active: false } });

  await audit(user, 'INVOICE_VOIDED', 'Invoice', inv._id, {
    number: inv.number || null,
    total: inv.total,
  });
  emitStaffEvent({ type: 'billing.changed', visitId: inv.visit ? String(inv.visit) : undefined, invoiceId: String(inv._id) });
  // فاتورة أمر خدمات طبية: يعود الأمر لانتظار إصدار فاتورة جديدة (استيراد ديناميكي لتفادي الدوران)
  const { onInvoiceVoided } = await import('./medicalOrderService.js');
  await onInvoiceVoided(inv._id).catch((e) => console.error('onInvoiceVoided failed:', e.message));
  return inv;
}
