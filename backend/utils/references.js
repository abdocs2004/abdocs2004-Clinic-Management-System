import mongoose from 'mongoose';

// أسماء عربية للسجلات المرتبطة تظهر في رسالة منع الحذف
const LABELS = {
  Visit: 'زيارات', Invoice: 'فواتير', Payment: 'مدفوعات', Prescription: 'روشتات', MedicalReport: 'تقارير طبية',
  LabRequest: 'طلبات تحاليل', RadiologyRequest: 'طلبات أشعة', MedicalServiceOrder: 'طلبات خدمات طبية',
  ToothEntry: 'سجلات أسنان', TreatmentPlanItem: 'خطط علاج', DentalChart: 'مخططات أسنان', PatientAttachment: 'مرفقات',
  CashShift: 'أدراج نقدية', CashMovement: 'حركات نقدية', DayClosing: 'إقفالات يومية', PayrollStatement: 'كشوف رواتب',
  PayrollPeriod: 'فترات رواتب', PayrollAdjustment: 'تسويات رواتب', CompensationProfile: 'ملفات رواتب',
  DoctorReferral: 'توصيات أقارب', Patient: 'مرضى', User: 'مستخدمين', Service: 'خدمات', Specialty: 'تخصصات',
};

// نماذج لا تمنع الحذف (سجل تدقيق وإعدادات وما شابه)
const NEVER_BLOCKS = new Set(['AuditLog', 'Setting', 'DisplayMedia', 'BackupRun']);

// يبحث في كل النماذج المحمّلة عن سجلات تشير إلى هذا العنصر (ref) ويعيد أسماءها العربية.
export async function findReferences(targetModel, id) {
  const found = new Set();
  for (const name of mongoose.modelNames()) {
    if (NEVER_BLOCKS.has(name)) continue;
    const Model = mongoose.model(name);
    const paths = [];
    Model.schema.eachPath((p, t) => {
      const ref = t.options?.ref || t.caster?.options?.ref || t.options?.type?.[0]?.ref;
      if (ref === targetModel) paths.push(p);
    });
    for (const p of paths) {
      const query = { [p]: id };
      if (name === targetModel) query._id = { $ne: id };
      if (await Model.exists(query)) found.add(LABELS[name] || name);
    }
  }
  return [...found];
}

export const inUseMessage = (what, labels) =>
  `لا يمكن حذف ${what} لأنه مرتبط بـ ${labels.join('، ')}. استخدم «تعطيل» بدلًا من الحذف للحفاظ على السجلات.`;
