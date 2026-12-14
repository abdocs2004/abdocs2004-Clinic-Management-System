import DentalChart from '../models/DentalChart.js';
import DentalProcedure from '../models/DentalProcedure.js';
import ToothEntry from '../models/ToothEntry.js';
import TreatmentPlanItem from '../models/TreatmentPlanItem.js';
import Patient from '../models/Patient.js';
import Specialty from '../models/Specialty.js';
import { dentitionOfFdi, isValidFdi } from '../config/dental.js';
import { getClinicDateKey } from './backupService.js';
import { zonedTimeToUtc } from './backupScheduler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { assertOwnsVisit } from '../utils/access.js';

function computeAgeFromPatient(patient) {
  if (!patient) return null;
  if (patient.dateOfBirth) {
    const dob = new Date(patient.dateOfBirth);
    if (!Number.isNaN(dob.getTime())) {
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
      return age;
    }
  }
  return typeof patient.age === 'number' ? patient.age : null;
}

export function defaultDentitionForAge(age) {
  if (age == null || Number.isNaN(age)) return 'PERMANENT';
  if (age < 6) return 'PRIMARY';
  return 'PERMANENT';
}

export function deriveToothStates(entries) {
  const byFdi = new Map();
  for (const e of entries) {
    if (!e.isActive || e.scope === 'MOUTH' || !e.fdi) continue;
    if (!byFdi.has(e.fdi)) byFdi.set(e.fdi, []);
    byFdi.get(e.fdi).push(e);
  }

  const teeth = {};
  for (const [fdi, list] of byFdi.entries()) {
    // Sort chronologically ascending
    const sorted = [...list].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const continuedSet = new Set(
      sorted.filter((x) => x.continuesEntry).map((x) => String(x.continuesEntry))
    );

    let lastProcIdx = -1;
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].procedureName) {
        lastProcIdx = i;
        break;
      }
    }

    let status = 'HEALTHY';
    let lastProcedureName = null;
    let sessionNo;
    if (lastProcIdx !== -1) {
      const procEntry = sorted[lastProcIdx];
      lastProcedureName = procEntry.procedureName;
      if (
        procEntry.needsMoreSessions &&
        !procEntry.abandonedAt &&
        !continuedSet.has(String(procEntry._id))
      ) {
        status = 'IN_PROGRESS';
        sessionNo = procEntry.sessionNo || 1;
      } else if (procEntry.resultStatus && procEntry.resultStatus !== 'NONE') {
        status = procEntry.resultStatus;
      } else {
        status = 'HEALTHY';
      }
    }

    const hasComplaint = sorted.some((e, idx) => {
      if (idx <= lastProcIdx) return false;
      return Boolean(e.complaint || (e.findings && e.findings.length > 0));
    });

    const latest = sorted[sorted.length - 1];
    teeth[fdi] = {
      status,
      hasComplaint,
      lastProcedureName,
      lastEntryAt: latest.createdAt,
      ...(sessionNo ? { sessionNo } : {}),
    };
  }
  return teeth;
}

function parseAsOfDate(asOf) {
  if (!asOf) return null;
  const raw = String(asOf).trim();
  let dt;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    dt = zonedTimeToUtc({ year: y, month: m, day: d, hour: 23, minute: 59 });
    dt = new Date(dt.getTime() + 59999);
  } else {
    dt = new Date(raw);
  }
  if (Number.isNaN(dt.getTime())) {
    throw new ApiError(400, 'صيغة تاريخ asOf غير صالحة');
  }
  const now = new Date();
  return dt > now ? now : dt;
}

export async function getChart(patientId, { asOf } = {}) {
  const asOfDate = parseAsOfDate(asOf);
  const entryFilter = { patient: patientId, isActive: true };
  if (asOfDate) {
    entryFilter.createdAt = { $lte: asOfDate };
  }

  const [patient, chart, entries, planItems] = await Promise.all([
    Patient.findById(patientId).select('age dateOfBirth').lean(),
    DentalChart.findOne({ patient: patientId }).lean(),
    ToothEntry.find(entryFilter).sort({ createdAt: 1 }).lean(),
    asOfDate
      ? Promise.resolve([])
      : TreatmentPlanItem.find({ patient: patientId, status: { $in: ['PLANNED', 'IN_PROGRESS'] }, fdi: { $ne: null } })
          .select('fdi')
          .lean(),
  ]);
  if (!patient) throw new ApiError(404, 'المريض غير موجود');

  const age = computeAgeFromPatient(patient);
  // السجلات القديمة المحفوظة بوضع «مختلطة» (أُلغي) تُعرض كأسنان دائمة
  const dentitionMode = chart?.dentitionMode && chart.dentitionMode !== 'MIXED' ? chart.dentitionMode : defaultDentitionForAge(age);
  const teeth = deriveToothStates(entries);

  const plannedCounts = {};
  for (const p of planItems) {
    plannedCounts[p.fdi] = (plannedCounts[p.fdi] || 0) + 1;
  }
  const plannedFdis = Object.keys(plannedCounts).map(Number);

  return {
    dentitionMode,
    teeth,
    hasData: entries.length > 0 || Boolean(chart),
    ...(asOfDate ? { asOf: asOfDate.toISOString() } : { plannedFdis, plannedCounts }),
  };
}

export async function setDentition(patientId, mode, user) {
  const patient = await Patient.exists({ _id: patientId });
  if (!patient) throw new ApiError(404, 'المريض غير موجود');

  const chart = await DentalChart.findOneAndUpdate(
    { patient: patientId },
    { $set: { dentitionMode: mode, updatedBy: user._id } },
    { new: true, upsert: true }
  );

  await audit(user, 'DENTAL_DENTITION_CHANGED', 'DentalChart', chart._id, {
    patientId: String(patientId),
    mode,
  });

  return { dentitionMode: chart.dentitionMode };
}

async function findOpenTreatmentForTooth(patientId, fdi) {
  const entries = await ToothEntry.find({ patient: patientId, fdi, isActive: true })
    .sort({ createdAt: 1 })
    .lean();
  const continuedSet = new Set(
    entries.filter((e) => e.continuesEntry).map((e) => String(e.continuesEntry))
  );
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.procedureName && e.needsMoreSessions && !e.abandonedAt && !continuedSet.has(String(e._id))) {
      return e;
    }
  }
  return null;
}

async function assertDentalVisitWritable(visit, user) {
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  assertOwnsVisit(visit, user);
  if (visit.status !== 'IN_CONSULTATION') {
    throw new ApiError(409, 'لا يمكن تعديل سجل الأسنان إلا أثناء الكشف (IN_CONSULTATION)');
  }
  const spec = await Specialty.findById(visit.specialty).select('uiProfile').lean();
  if (!spec || spec.uiProfile !== 'DENTAL') {
    throw new ApiError(403, 'هذه الزيارة لا تتبع تخصص طب الأسنان');
  }
}

export async function recomputePlanItemStatus(itemId) {
  if (!itemId) return null;
  const item = await TreatmentPlanItem.findById(itemId);
  if (!item || item.status === 'CANCELLED') return item;

  const entries = await ToothEntry.find({ planItem: item._id, isActive: true })
    .sort({ createdAt: 1 })
    .lean();

  if (entries.length === 0) {
    item.status = 'PLANNED';
  } else {
    const last = entries[entries.length - 1];
    item.status = last.needsMoreSessions && !last.abandonedAt ? 'IN_PROGRESS' : 'DONE';
  }
  await item.save();
  return item;
}

export async function createEntry(visit, payload, user) {
  await assertDentalVisitWritable(visit, user);

  let procedure = null;
  let procedureCode = payload.procedureCode || null;
  let procedureName = payload.procedureName ? String(payload.procedureName).trim() : null;
  let resultStatus = null;
  let scope = payload.scope || 'TOOTH';

  if (payload.procedureId) {
    procedure = await DentalProcedure.findById(payload.procedureId).lean();
    if (!procedure || !procedure.active) {
      throw new ApiError(400, 'الإجراء المختار غير موجود أو معطّل');
    }
    scope = procedure.scope || 'TOOTH';
    procedureCode = procedure.code;
    procedureName = procedure.nameAr;
    resultStatus = procedure.resultStatus;
  }

  const fdi = payload.fdi != null ? Number(payload.fdi) : null;
  if (scope === 'MOUTH') {
    if (fdi != null) {
      throw new ApiError(400, 'إجراءات الفم كله لا ترتبط برقم سن محدد');
    }
    if (payload.surfaces && payload.surfaces.length > 0) {
      throw new ApiError(400, 'الأسطح متاحة لمدخلات السن الواحد فقط');
    }
  } else {
    if (!isValidFdi(fdi)) {
      throw new ApiError(400, 'رقم السن (FDI) غير صالح');
    }
    const toothDentition = dentitionOfFdi(fdi);
    if (procedure && procedure.dentition !== 'BOTH' && procedure.dentition !== toothDentition) {
      throw new ApiError(400, 'هذا الإجراء غير متوافق مع نوع السن (دائم/لبني)');
    }
  }

  if (payload.nextSessionDays != null && !payload.needsMoreSessions) {
    throw new ApiError(400, 'أيام الجلسة القادمة تُقبل فقط عند تحديد الحاجة لجلسات أخرى');
  }

  let nextSessionSuggestedAt = undefined;
  if (payload.nextSessionDays != null && payload.needsMoreSessions) {
    const baseDay = visit.visitDate ? getClinicDateKey(new Date(visit.visitDate)) : getClinicDateKey(new Date());
    const [y, m, d] = baseDay.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + Number(payload.nextSessionDays)));
    nextSessionSuggestedAt = zonedTimeToUtc({
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate(),
      hour: 10,
      minute: 0,
    });
  }

  let continuesEntry = undefined;
  let sessionNo = 1;
  let planItemId = payload.planItemId || null;

  const isProcedureEntry = Boolean(procedureName || payload.continuesEntryId);
  if (isProcedureEntry && scope === 'TOOTH') {
    const openEntry = await findOpenTreatmentForTooth(visit.patient, fdi);
    if (openEntry) {
      if (payload.continuesEntryId) {
        if (String(payload.continuesEntryId) !== String(openEntry._id)) {
          throw Object.assign(new ApiError(409, 'المدخل المحدد للمتابعة لا يطابق العلاج المفتوح الحالي'), { code: 'SESSION_CONFLICT' });
        }
        continuesEntry = openEntry._id;
        sessionNo = (openEntry.sessionNo || 1) + 1;
        if (!planItemId && openEntry.planItem) {
          planItemId = openEntry.planItem;
        }
        if (!procedureName) {
          procedure = openEntry.procedure || null;
          procedureCode = openEntry.procedureCode || null;
          procedureName = openEntry.procedureName || null;
          resultStatus = openEntry.resultStatus || null;
        }
      } else if (payload.abandonOpen) {
        await ToothEntry.updateOne({ _id: openEntry._id }, { $set: { abandonedAt: new Date() } });
      } else {
        throw Object.assign(
          new ApiError(409, 'يوجد علاج مفتوح لهذا السن؛ اختر متابعة الجلسة أو بدء علاج جديد'),
          {
            code: 'OPEN_TREATMENT',
            details: {
              entryId: String(openEntry._id),
              procedureName: openEntry.procedureName,
              sessionNo: openEntry.sessionNo || 1,
            },
          }
        );
      }
    }
  }

  if (planItemId) {
    const planItem = await TreatmentPlanItem.findById(planItemId).lean();
    if (!planItem || String(planItem.patient) !== String(visit.patient)) {
      throw new ApiError(400, 'بند الخطة غير موجود أو لا يتبع هذا المريض');
    }
    if (planItem.status !== 'PLANNED' && planItem.status !== 'IN_PROGRESS') {
      throw new ApiError(400, 'لا يمكن ربط مدخل ببند خطة منتهٍ أو ملغى');
    }
    if ((planItem.fdi || null) !== (fdi || null)) {
      throw new ApiError(400, 'رقم السن لا يطابق بند الخطة');
    }
    if (procedure && planItem.procedure && String(procedure._id || procedure) !== String(planItem.procedure)) {
      throw new ApiError(400, 'الإجراء لا يطابق بند الخطة');
    }
  }

  if (!payload.complaint && (!payload.findings || payload.findings.length === 0) && !procedureName) {
    throw new ApiError(400, 'يجب إدخال شكوى أو نتيجة فحص أو إجراء واحد على الأقل');
  }

  try {
    const doc = await ToothEntry.create({
      patient: visit.patient,
      visit: visit._id,
      doctor: user._id,
      scope,
      ...(fdi != null ? { fdi } : {}),
      surfaces: scope === 'TOOTH' ? payload.surfaces || [] : [],
      complaint: payload.complaint || undefined,
      findings: payload.findings || [],
      procedure: procedure?._id || procedure || undefined,
      procedureCode: procedureCode || undefined,
      procedureName: procedureName || undefined,
      resultStatus,
      needsMoreSessions: Boolean(payload.needsMoreSessions),
      sessionNo,
      ...(continuesEntry ? { continuesEntry } : {}),
      ...(nextSessionSuggestedAt ? { nextSessionSuggestedAt } : {}),
      ...(planItemId ? { planItem: planItemId } : {}),
      notes: payload.notes || undefined,
    });

    if (planItemId) {
      await recomputePlanItemStatus(planItemId);
    }

    await audit(user, 'DENTAL_ENTRY_CREATED', 'ToothEntry', doc._id, {
      entryId: String(doc._id),
      fdi: doc.fdi || null,
    });

    return doc;
  } catch (err) {
    if (err.code === 11000) {
      throw Object.assign(new ApiError(409, 'تم تسجيل جلسة متابعة لهذا العلاج بالفعل'), { code: 'SESSION_CONFLICT' });
    }
    throw err;
  }
}

export async function updateEntry(visit, entryId, payload, user) {
  await assertDentalVisitWritable(visit, user);
  const entry = await ToothEntry.findOne({ _id: entryId, visit: visit._id, isActive: true });
  if (!entry) throw new ApiError(404, 'المدخل غير موجود');

  if (payload.complaint !== undefined) entry.complaint = payload.complaint || undefined;
  if (payload.findings !== undefined) entry.findings = payload.findings;
  if (payload.notes !== undefined) entry.notes = payload.notes || undefined;
  if (payload.needsMoreSessions !== undefined) entry.needsMoreSessions = Boolean(payload.needsMoreSessions);

  if (payload.procedureId !== undefined) {
    if (payload.procedureId === null) {
      entry.procedure = undefined;
      entry.procedureCode = undefined;
      entry.procedureName = payload.procedureName || undefined;
      entry.resultStatus = null;
    } else {
      const proc = await DentalProcedure.findById(payload.procedureId).lean();
      if (!proc || !proc.active) throw new ApiError(400, 'الإجراء المختار غير موجود أو معطّل');
      const toothDent = dentitionOfFdi(entry.fdi);
      if (proc.dentition !== 'BOTH' && proc.dentition !== toothDent) {
        throw new ApiError(400, 'هذا الإجراء غير متوافق مع نوع السن');
      }
      entry.procedure = proc._id;
      entry.procedureCode = proc.code;
      entry.procedureName = proc.nameAr;
      entry.resultStatus = proc.resultStatus;
    }
  } else if (payload.procedureName !== undefined) {
    entry.procedure = undefined;
    entry.procedureCode = undefined;
    entry.procedureName = payload.procedureName || undefined;
    entry.resultStatus = null;
  }

  await entry.save();
  if (entry.planItem) {
    await recomputePlanItemStatus(entry.planItem);
  }
  await audit(user, 'DENTAL_ENTRY_UPDATED', 'ToothEntry', entry._id, {
    entryId: String(entry._id),
    fdi: entry.fdi,
  });
  return entry;
}

export async function voidEntry(entryId, reason, user, { isAdmin = false, visit = null } = {}) {
  const entry = await ToothEntry.findOne({ _id: entryId, isActive: true });
  if (!entry) throw new ApiError(404, 'المدخل غير موجود');

  if (!isAdmin) {
    await assertDentalVisitWritable(visit, user);
    if (String(entry.visit) !== String(visit._id)) {
      throw new ApiError(404, 'المدخل غير موجود في هذه الزيارة');
    }
  }

  entry.isActive = false;
  entry.voidedAt = new Date();
  entry.voidedBy = user._id;
  entry.voidReason = reason || 'تصحيح أثناء الكشف';
  await entry.save();

  if (entry.planItem) {
    await recomputePlanItemStatus(entry.planItem);
  }

  await audit(user, 'DENTAL_ENTRY_VOIDED', 'ToothEntry', entry._id, {
    entryId: String(entry._id),
    fdi: entry.fdi,
  });
  return entry;
}

export async function toothHistory(patientId, fdi) {
  if (!isValidFdi(Number(fdi))) throw new ApiError(400, 'رقم السن (FDI) غير صالح');
  return ToothEntry.find({ patient: patientId, fdi: Number(fdi), isActive: true })
    .populate('doctor', 'name')
    .sort({ createdAt: -1 })
    .lean();
}

export async function listVisitEntries(visitId) {
  return ToothEntry.find({ visit: visitId, isActive: true })
    .populate('doctor', 'name')
    .sort({ createdAt: 1 })
    .lean();
}

export async function listPlan(patientId) {
  const items = await TreatmentPlanItem.find({ patient: patientId })
    .sort({ phase: 1, createdAt: 1 })
    .lean();

  let total = 0;
  let doneTotal = 0;
  let remainingTotal = 0;
  const countsByStatus = { PLANNED: 0, IN_PROGRESS: 0, DONE: 0, CANCELLED: 0 };

  for (const it of items) {
    countsByStatus[it.status] = (countsByStatus[it.status] || 0) + 1;
    if (it.status === 'CANCELLED') continue;
    const lineTotal = (it.quantity || 1) * (it.unitPrice || 0);
    total += lineTotal;
    if (it.status === 'DONE') doneTotal += lineTotal;
    else remainingTotal += lineTotal;
  }

  return {
    items,
    totals: { total, doneTotal, remainingTotal, countsByStatus },
  };
}

export async function createPlanItem(patientId, payload, user) {
  const patient = await Patient.exists({ _id: patientId });
  if (!patient) throw new ApiError(404, 'المريض غير موجود');

  let procedure = null;
  let procedureCode = null;
  let procedureName = payload.procedureName ? String(payload.procedureName).trim() : '';
  let scope = payload.scope || 'TOOTH';
  let unitPrice = payload.unitPrice;

  if (payload.procedureId) {
    procedure = await DentalProcedure.findById(payload.procedureId).lean();
    if (!procedure || !procedure.active) {
      throw new ApiError(400, 'الإجراء المختار غير موجود أو معطّل');
    }
    scope = procedure.scope || 'TOOTH';
    procedureCode = procedure.code;
    procedureName = procedure.nameAr;
    if (unitPrice === undefined || unitPrice === null) {
      unitPrice = procedure.defaultPrice ?? 0;
    }
  }

  const fdi = payload.fdi != null ? Number(payload.fdi) : null;
  if (scope === 'MOUTH') {
    if (fdi != null) throw new ApiError(400, 'إجراءات الفم كله لا ترتبط برقم سن');
    if (payload.surfaces && payload.surfaces.length > 0) {
      throw new ApiError(400, 'الأسطح متاحة لبنود السن الواحد فقط');
    }
  } else {
    if (!isValidFdi(fdi)) throw new ApiError(400, 'رقم السن (FDI) غير صالح');
    if (procedure && procedure.dentition !== 'BOTH' && procedure.dentition !== dentitionOfFdi(fdi)) {
      throw new ApiError(400, 'الإجراء غير متوافق مع نوع السن');
    }
  }

  const doc = await TreatmentPlanItem.create({
    patient: patientId,
    createdBy: user._id,
    visit: payload.visitId || undefined,
    fdi,
    procedure: procedure?._id || undefined,
    procedureCode: procedureCode || undefined,
    procedureName,
    scope,
    surfaces: scope === 'TOOTH' ? payload.surfaces || [] : [],
    quantity: payload.quantity ?? 1,
    unitPrice: unitPrice ?? 0,
    phase: payload.phase ?? 1,
    notes: payload.notes || undefined,
  });

  await audit(user, 'DENTAL_PLAN_ITEM_CREATED', 'TreatmentPlanItem', doc._id, {
    patientId: String(patientId),
    fdi: doc.fdi,
  });
  return doc;
}

export async function updatePlanItem(patientId, itemId, payload, user) {
  const item = await TreatmentPlanItem.findOne({ _id: itemId, patient: patientId });
  if (!item) throw new ApiError(404, 'بند الخطة غير موجود');
  if (item.status !== 'PLANNED' && item.status !== 'IN_PROGRESS') {
    throw new ApiError(409, 'لا يمكن تعديل بند منتهٍ أو ملغى');
  }

  if (payload.procedureId !== undefined) {
    if (item.status !== 'PLANNED') {
      throw new ApiError(409, 'تغيير الإجراء مسموح لبنود PLANNED فقط');
    }
    const proc = await DentalProcedure.findById(payload.procedureId).lean();
    if (!proc || !proc.active) throw new ApiError(400, 'الإجراء غير موجود أو معطّل');
    item.procedure = proc._id;
    item.procedureCode = proc.code;
    item.procedureName = proc.nameAr;
    item.scope = proc.scope || 'TOOTH';
  }

  if (payload.surfaces !== undefined) item.surfaces = item.scope === 'TOOTH' ? payload.surfaces : [];
  if (payload.quantity !== undefined) item.quantity = payload.quantity;
  if (payload.unitPrice !== undefined) item.unitPrice = payload.unitPrice;
  if (payload.phase !== undefined) item.phase = payload.phase;
  if (payload.notes !== undefined) item.notes = payload.notes || undefined;

  await item.save();
  await audit(user, 'DENTAL_PLAN_ITEM_UPDATED', 'TreatmentPlanItem', item._id, {
    patientId: String(patientId),
    fdi: item.fdi,
  });
  return item;
}

export async function cancelPlanItem(patientId, itemId, reason, user) {
  const item = await TreatmentPlanItem.findOne({ _id: itemId, patient: patientId });
  if (!item) throw new ApiError(404, 'بند الخطة غير موجود');
  if (item.status === 'DONE') throw new ApiError(409, 'لا يمكن إلغاء بند منفذ');
  if (item.status === 'CANCELLED') throw new ApiError(409, 'البند ملغى بالفعل');

  item.status = 'CANCELLED';
  item.cancelledAt = new Date();
  item.cancelledBy = user._id;
  item.cancelReason = reason;
  await item.save();

  await audit(user, 'DENTAL_PLAN_ITEM_CANCELLED', 'TreatmentPlanItem', item._id, {
    patientId: String(patientId),
    fdi: item.fdi,
  });
  return item;
}

export async function openTreatments(user, { page = 1, limit = 20, overdueOnly = false } = {}) {
  const entries = await ToothEntry.find({
    isActive: true,
    scope: { $ne: 'MOUTH' },
    fdi: { $ne: null },
  })
    .populate('patient', 'fullName serialNumber')
    .populate('doctor', 'name')
    .sort({ createdAt: 1 })
    .lean();

  const byKey = new Map();
  for (const e of entries) {
    if (!e.patient) continue;
    const key = `${e.patient._id}:${e.fdi}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(e);
  }

  const todayKey = getClinicDateKey(new Date());
  const todayMs = new Date(`${todayKey}T00:00:00Z`).getTime();
  const openList = [];

  for (const list of byKey.values()) {
    const continuedSet = new Set(list.filter((x) => x.continuesEntry).map((x) => String(x.continuesEntry)));
    let lastProc = null;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].procedureName) {
        lastProc = list[i];
        break;
      }
    }
    if (!lastProc || !lastProc.needsMoreSessions || lastProc.abandonedAt || continuedSet.has(String(lastProc._id))) {
      continue;
    }
    if (user.role === 'DOCTOR' && String(lastProc.doctor?._id || lastProc.doctor) !== String(user._id)) {
      continue;
    }

    const lastDayKey = getClinicDateKey(new Date(lastProc.createdAt));
    const lastDayMs = new Date(`${lastDayKey}T00:00:00Z`).getTime();
    const daysSince = Math.max(0, Math.round((todayMs - lastDayMs) / 86400000));

    let overdue = false;
    if (lastProc.nextSessionSuggestedAt) {
      const sugKey = getClinicDateKey(new Date(lastProc.nextSessionSuggestedAt));
      overdue = todayKey > sugKey;
    }
    if (overdueOnly && !overdue) continue;

    openList.push({
      entryId: String(lastProc._id),
      patient: {
        id: String(lastProc.patient._id),
        fullName: lastProc.patient.fullName,
        serialNumber: lastProc.patient.serialNumber,
      },
      fdi: lastProc.fdi,
      procedureName: lastProc.procedureName,
      sessionNo: lastProc.sessionNo || 1,
      lastSessionAt: lastProc.createdAt,
      daysSince,
      nextSessionSuggestedAt: lastProc.nextSessionSuggestedAt || null,
      overdue,
      doctor: lastProc.doctor ? { id: String(lastProc.doctor._id), name: lastProc.doctor.name } : null,
    });
  }

  // Sort: overdue first, then oldest lastSessionAt
  openList.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    return new Date(a.lastSessionAt) - new Date(b.lastSessionAt);
  });

  const total = openList.length;
  const skip = (page - 1) * limit;
  return {
    items: openList.slice(skip, skip + limit),
    meta: { page, limit, total },
  };
}
