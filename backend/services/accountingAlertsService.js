import CashShift from '../models/CashShift.js';
import Invoice from '../models/Invoice.js';
import Service from '../models/Service.js';
import DayClosing from '../models/DayClosing.js';
import { getBillingConfig } from './serviceCatalogService.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, toCents } from '../utils/money.js';

export async function getAlerts() {
  const cfg = await getBillingConfig();
  const overdueMs = Number(cfg.overdueDays || 30) * 86400000;
  const now = Date.now();
  const todayDk = dayKey(new Date());

  const [
    overdueInvoices,
    needsPricingCount,
    zeroLineInvoicesCount,
    allShifts,
    closedDays,
  ] = await Promise.all([
    Invoice.find({ status: 'ISSUED', balance: { $gt: 0 }, issuedAt: { $lt: new Date(now - overdueMs) } }).select('balance').lean(),
    Service.countDocuments({ active: true, needsPricing: true }),
    Invoice.countDocuments({ status: { $in: ['ISSUED', 'PAID'] }, 'lines.unitPrice': 0 }),
    CashShift.find().select('openedAt').lean(),
    DayClosing.find({ status: 'CLOSED' }).select('dayKey').lean(),
  ]);

  const alerts = [];

  const closedSet = new Set(closedDays.map((d) => d.dayKey));
  const unclosedPastDays = new Set();
  for (const s of allShifts) {
    const dk = dayKey(new Date(s.openedAt));
    if (dk < todayDk && !closedSet.has(dk)) unclosedPastDays.add(dk);
  }
  if (unclosedPastDays.size > 0) {
    alerts.push({
      code: 'UNCLOSED_PAST_DAYS',
      severity: 'warning',
      count: unclosedPastDays.size,
      message: `توجد ${unclosedPastDays.size} أيام ماضية بها عمليات مالية ولم تُقفل بعد`,
      link: '/accounting/closing',
    });
  }

  if (overdueInvoices.length > 0) {
    const sumCents = overdueInvoices.reduce((s, i) => s + toCents(i.balance || 0), 0);
    alerts.push({
      code: 'OVERDUE_INVOICES',
      severity: 'warning',
      count: overdueInvoices.length,
      message: `توجد ${overdueInvoices.length} فاتورة متأخرة (أكثر من ${cfg.overdueDays} يومًا) بإجمالي ${fromCents(sumCents)}`,
      link: '/accounting/invoices',
    });
  }

  if (needsPricingCount > 0) {
    alerts.push({
      code: 'SERVICES_NEED_PRICING',
      severity: 'info',
      count: needsPricingCount,
      message: `توجد ${needsPricingCount} خدمات فعّالة تحتاج تسعيرًا في الكتالوج`,
      link: '/accounting/services',
    });
  }

  if (zeroLineInvoicesCount > 0) {
    alerts.push({
      code: 'ZERO_PRICE_LINES',
      severity: 'info',
      count: zeroLineInvoicesCount,
      message: `توجد ${zeroLineInvoicesCount} فواتير صادرة تحتوي بنودًا بسعر 0`,
      link: '/accounting/invoices',
    });
  }

  return alerts;
}
