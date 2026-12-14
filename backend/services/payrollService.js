import CompensationProfile from '../models/CompensationProfile.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Visit from '../models/Visit.js';
import { toCents, fromCents } from '../utils/money.js';
import { ApiError } from '../utils/apiError.js';

export function getMonthRange(monthStr) {
  if (!/^\d{4}-\d{2}$/.test(String(monthStr || ''))) {
    throw new ApiError(400, 'صيغة الشهر يجب أن تكون YYYY-MM', 'INVALID_MONTH');
  }
  const [y, m] = monthStr.split('-').map(Number);
  if (m < 1 || m > 12) {
    throw new ApiError(400, 'رقم الشهر غير صالح', 'INVALID_MONTH');
  }
  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
  return { start, end };
}

/**
 * دالة حساب صرفة: راتب أساسي ثابت + نسبة ربح واحدة تُطبَّق على إجمالي صافي ما دخل
 * من مرضى الدكتور (فواتير زياراته بعد الخصومات)، مع خصم مستردات الفترة.
 * visitDoctorMap: Map(visitId -> doctorId) لتحديد زيارات كل دكتور.
 */
// تصنيف إيراد الدكتور: كشف/إعادة كشف، تحاليل، أشعة، وغيرها
const REVENUE_GROUP = { CONSULTATION: 'CONSULTATION', FOLLOW_UP: 'CONSULTATION', LAB: 'LAB', RADIOLOGY: 'RADIOLOGY' };
const GROUP_LABEL = { CONSULTATION: 'كشف', LAB: 'تحاليل', RADIOLOGY: 'أشعة', OTHER: 'خدمات أخرى' };

export function calculateDoctorPayroll({ doctorId, profile, invoices = [], refunds = [], visitDoctorMap = new Map() }) {
  const docIdStr = String(doctorId);
  const lines = [];
  const percentBp = Math.max(0, Math.round(Number(profile?.profitPercentBp || 0)));
  const belongsToDoctor = (inv) => inv?.visit && visitDoctorMap.get(String(inv.visit)) === docIdStr;

  // 1. الراتب الأساسي
  const baseSalaryCents = Math.max(0, Math.round(Number(profile?.baseSalaryCents || 0)));
  if (baseSalaryCents > 0) {
    lines.push({
      type: 'BASE',
      invoiceId: null,
      invoiceNumber: null,
      lineId: null,
      category: 'BASE',
      basisAmountCents: baseSalaryCents,
      percentBp: 10000,
      amountCents: baseSalaryCents,
      note: 'الراتب الأساسي الشهري',
    });
  }

  let totalRevenueCents = 0;
  const distinctVisits = new Set();

  // 2. نسبة الدكتور من صافي (بعد الخصم) ما دفعه مرضاه: الكشف + التحاليل + الأشعة
  // التي طلبها. تُحتسب فقط عند سداد الفاتورة بالكامل، وتُفصَّل حسب النوع.
  for (const inv of invoices) {
    if (!inv || inv.status !== 'PAID') continue;
    if (!belongsToDoctor(inv)) continue;

    const groups = new Map();
    for (const item of inv.lines || []) {
      const key = REVENUE_GROUP[item.category] || 'OTHER';
      groups.set(key, (groups.get(key) || 0) + toCents(item.net));
    }
    const netCents = [...groups.values()].reduce((s, c) => s + c, 0);
    if (netCents <= 0) continue;
    totalRevenueCents += netCents;
    distinctVisits.add(String(inv.visit));

    if (percentBp > 0) {
      for (const [group, cents] of groups) {
        if (cents <= 0) continue;
        lines.push({
          type: 'COMMISSION',
          invoiceId: inv._id || null,
          invoiceNumber: inv.number || null,
          lineId: null,
          category: group,
          description: `نصيب الدكتور (${GROUP_LABEL[group]}) من فاتورة ${inv.number || ''}`.trim(),
          basisAmountCents: cents,
          percentBp,
          amountCents: Math.round((cents * percentBp) / 10000),
        });
      }
    }
  }

  // 3. خصم نسبة الدكتور من المبالغ المستردة في الفترة لفواتير مرضاه
  if (percentBp > 0) {
    for (const ref of refunds) {
      const inv = ref.invoice;
      if (!inv || inv.status === 'DRAFT' || !belongsToDoctor(inv)) continue;
      const refundCents = Math.abs(toCents(ref.amount));
      if (refundCents <= 0) continue;
      const clawbackCents = -Math.round((refundCents * percentBp) / 10000);
      if (clawbackCents !== 0) {
        lines.push({
          type: 'REFUND_CLAWBACK',
          invoiceId: inv._id || null,
          invoiceNumber: inv.number || null,
          lineId: null,
          category: 'PROFIT',
          description: `استرداد على فاتورة ${inv.number || ''}`.trim(),
          basisAmountCents: -refundCents,
          percentBp,
          amountCents: clawbackCents,
        });
      }
    }
  }

  const byCategory = {};
  let grossCommissionCents = 0;
  let clawbackTotalCents = 0;
  let netPayCents = 0;
  for (const l of lines) {
    netPayCents += l.amountCents;
    if (l.type === 'COMMISSION') grossCommissionCents += l.amountCents;
    if (l.type === 'REFUND_CLAWBACK') clawbackTotalCents += l.amountCents;
    if (!byCategory[l.category]) byCategory[l.category] = { category: l.category, count: 0, amountCents: 0 };
    byCategory[l.category].count += 1;
    byCategory[l.category].amountCents += l.amountCents;
  }

  return {
    doctorId: docIdStr,
    summary: {
      baseSalaryCents,
      profitPercentBp: percentBp,
      grossCommissionCents,
      refundClawbackCents: clawbackTotalCents,
      supplyDeductionCents: 0,
      netPayCents,
      netPay: fromCents(netPayCents),
      totalRevenueCents,
      visitCount: distinctVisits.size,
    },
    byCategory: Object.values(byCategory),
    lines,
  };
}

// يبني خريطة (زيارة -> دكتور) للفواتير والمستردات المعنية بالفترة
export async function buildVisitDoctorMap(invoices = [], refunds = []) {
  const ids = new Set();
  for (const inv of invoices) if (inv?.visit) ids.add(String(inv.visit));
  for (const r of refunds) if (r?.invoice?.visit) ids.add(String(r.invoice.visit));
  if (!ids.size) return new Map();
  const visits = await Visit.find({ _id: { $in: [...ids] } }).select('doctor').lean();
  return new Map(visits.map((v) => [String(v._id), String(v.doctor)]));
}

export async function previewDoctorPayroll({ doctorId, month }) {
  if (!doctorId) throw new ApiError(400, 'معرّف الطبيب مطلوب', 'DOCTOR_REQUIRED');
  const { start, end } = getMonthRange(month);

  const profile = await CompensationProfile.findOne({
    doctor: doctorId,
    effectiveFrom: { $lte: end },
  })
    .sort({ effectiveFrom: -1 })
    .populate('doctor', 'name email')
    .lean();

  if (!profile) {
    throw new ApiError(404, 'لا يوجد ملف تعويضات سارٍ لهذا الطبيب في هذه الفترة', 'PROFILE_NOT_FOUND');
  }

  const [invoices, refunds] = await Promise.all([
    Invoice.find({
      status: { $in: ['ISSUED', 'PAID'] },
      issuedAt: { $gte: start, $lt: end },
    }).lean(),
    Payment.find({
      type: 'REFUND',
      createdAt: { $gte: start, $lt: end },
    })
      .populate('invoice')
      .lean(),
  ]);

  const visitDoctorMap = await buildVisitDoctorMap(invoices, refunds);
  const calc = calculateDoctorPayroll({ doctorId, profile, invoices, refunds, visitDoctorMap });
  return {
    month,
    doctor: profile.doctor,
    profileId: profile._id,
    effectiveFrom: profile.effectiveFrom,
    ...calc,
  };
}
