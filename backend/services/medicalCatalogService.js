import Service from '../models/Service.js';
import MedicalServiceCategory from '../models/MedicalServiceCategory.js';
import { DEPARTMENTS, DEFAULT_CATEGORIES, CONTRAST_OPTIONS } from '../config/medicalOrders.js';
import { round2 } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

const PREFIX = { LAB: 'LAB', RADIOLOGY: 'RAD' };

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** يُنشئ التصنيفات الافتراضية لأي قسم لا يملك تصنيفات بعد (آمن للتكرار). */
export async function ensureDefaultCategories() {
  for (const department of DEPARTMENTS) {
    if (await MedicalServiceCategory.exists({ department })) continue;
    await MedicalServiceCategory.insertMany(
      DEFAULT_CATEGORIES[department].map(([code, nameAr], i) => ({ department, code, nameAr, order: i + 1 })),
      { ordered: false }
    ).catch(() => {});
  }
}

export async function listCategories({ department, activeOnly = false } = {}) {
  await ensureDefaultCategories();
  const filter = {};
  if (department) filter.department = department;
  if (activeOnly) filter.active = true;
  const cats = await MedicalServiceCategory.find(filter).sort({ department: 1, order: 1, nameAr: 1 }).lean();
  const counts = await Service.aggregate([
    { $match: { medicalCategory: { $ne: null } } },
    { $group: { _id: '$medicalCategory', n: { $sum: 1 } } },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  return cats.map((c) => ({ ...c, servicesCount: byId.get(String(c._id)) || 0 }));
}

export async function createCategory({ department, code, nameAr }, user) {
  const maxOrder = await MedicalServiceCategory.findOne({ department }).sort({ order: -1 }).select('order').lean();
  try {
    const doc = await MedicalServiceCategory.create({ department, code, nameAr, order: (maxOrder?.order || 0) + 1 });
    await audit({ user }, 'MEDICAL_CATEGORY_CREATED', 'MedicalServiceCategory', doc._id, { department, code });
    return doc;
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'يوجد تصنيف بنفس الكود أو الاسم في هذا القسم');
    throw err;
  }
}

export async function updateCategory(id, payload, user) {
  const doc = await MedicalServiceCategory.findById(id);
  if (!doc) throw new ApiError(404, 'التصنيف غير موجود');
  if (payload.nameAr !== undefined) doc.nameAr = payload.nameAr;
  if (payload.active !== undefined) doc.active = payload.active;
  if (payload.order !== undefined) doc.order = payload.order;
  try {
    await doc.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'يوجد تصنيف بنفس الاسم في هذا القسم');
    throw err;
  }
  await audit({ user }, 'MEDICAL_CATEGORY_UPDATED', 'MedicalServiceCategory', doc._id, { active: doc.active });
  return doc;
}

export async function nextServiceCode(department) {
  const prefix = PREFIX[department];
  const last = await Service.find({ code: new RegExp(`^${prefix}\\d+$`) }).select('code').lean();
  const max = last.reduce((m, s) => Math.max(m, Number(s.code.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export async function listMedicalServices({ department, categoryId, q, active, activeOnly = false } = {}) {
  const filter = { category: department ? department : { $in: DEPARTMENTS } };
  if (categoryId) filter.medicalCategory = categoryId;
  if (activeOnly) filter.active = true;
  else if (active === 'true' || active === true) filter.active = true;
  else if (active === 'false' || active === false) filter.active = false;
  if (q && String(q).trim()) {
    const rx = new RegExp(escapeRegex(String(q).trim()), 'i');
    filter.$or = [{ nameAr: rx }, { code: rx }];
  }
  return Service.find(filter).populate('medicalCategory', 'nameAr code department active').sort({ code: 1 }).lean();
}

// خصائص الأشعة فقط تُحفظ للأشعة؛ المعمل لا يحمل خصائص.
function cleanAttributes(department, attrs = {}) {
  if (department !== 'RADIOLOGY') return {};
  const out = {};
  if (attrs.bodyPart) out.bodyPart = String(attrs.bodyPart).trim();
  if (attrs.views) out.views = Number(attrs.views);
  if (attrs.examKind) out.examKind = String(attrs.examKind).trim();
  if (attrs.contrast && CONTRAST_OPTIONS.includes(attrs.contrast)) out.contrast = attrs.contrast;
  return out;
}

async function assertCategory(categoryId, department) {
  const cat = await MedicalServiceCategory.findById(categoryId).lean();
  if (!cat || cat.department !== department) throw new ApiError(400, 'التصنيف غير صالح لهذا القسم');
  if (!cat.active) throw new ApiError(400, 'التصنيف موقوف');
  return cat;
}

export async function createMedicalService(payload, user) {
  const { department } = payload;
  await assertCategory(payload.categoryId, department);
  const code = (payload.code || (await nextServiceCode(department))).toUpperCase();
  try {
    const doc = await Service.create({
      code,
      nameAr: payload.nameAr,
      category: department,
      defaultPrice: round2(payload.price),
      active: payload.active ?? true,
      medicalCategory: payload.categoryId,
      description: payload.description || undefined,
      attributes: cleanAttributes(department, payload.attributes),
    });
    await audit({ user }, 'MEDICAL_SERVICE_CREATED', 'Service', doc._id, { code, price: doc.defaultPrice });
    return doc;
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, `الكود ${code} مستخدم بالفعل`);
    throw err;
  }
}

export async function updateMedicalService(id, payload, user) {
  const doc = await Service.findOne({ _id: id, category: { $in: DEPARTMENTS } });
  if (!doc) throw new ApiError(404, 'الخدمة غير موجودة');
  const before = { price: doc.defaultPrice, active: doc.active };
  if (payload.nameAr !== undefined) doc.nameAr = payload.nameAr;
  if (payload.price !== undefined) doc.defaultPrice = round2(payload.price);
  if (payload.active !== undefined) doc.active = payload.active;
  if (payload.description !== undefined) doc.description = payload.description || undefined;
  if (payload.categoryId !== undefined) {
    await assertCategory(payload.categoryId, doc.category);
    doc.medicalCategory = payload.categoryId;
  }
  if (payload.attributes !== undefined) doc.attributes = cleanAttributes(doc.category, payload.attributes);
  await doc.save();
  await audit({ user }, 'MEDICAL_SERVICE_UPDATED', 'Service', doc._id, { code: doc.code, before, price: doc.defaultPrice, active: doc.active });
  return doc;
}

/**
 * استيراد دفعة خدمات (CSV/Excel بعد تحويله لصفوف). upsert بالكود.
 * يعيد تقريرًا بما أُنشئ/حُدّث والصفوف المرفوضة؛ لا يُنشئ تصنيفات جديدة.
 */
export async function importMedicalServices(department, rows, user) {
  const cats = await MedicalServiceCategory.find({ department }).lean();
  const byKey = new Map();
  cats.forEach((c) => { byKey.set(c.code.toUpperCase(), c); byKey.set(c.nameAr.trim().toLowerCase(), c); });
  const report = { created: 0, updated: 0, errors: [] };

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const line = i + 2; // رقم السطر في الملف (بعد سطر العناوين)
    try {
      const nameAr = String(row.nameAr || '').trim();
      const price = Number(row.price);
      if (!nameAr) throw new Error('اسم الخدمة مطلوب');
      if (!Number.isFinite(price) || price < 0) throw new Error('السعر غير صالح');
      const catKey = String(row.category || '').trim();
      const cat = byKey.get(catKey.toUpperCase()) || byKey.get(catKey.toLowerCase());
      if (!cat) throw new Error(`تصنيف غير معروف: ${catKey || '(فارغ)'}`);
      const code = String(row.code || '').trim().toUpperCase();
      const existing = code ? await Service.findOne({ code }) : null;
      const active = row.active === undefined || row.active === '' ? true : !['false', '0', 'no', 'لا', 'موقوف'].includes(String(row.active).trim().toLowerCase());
      const attributes = cleanAttributes(department, {
        bodyPart: row.bodyPart, views: row.views || undefined, examKind: row.examKind, contrast: String(row.contrast || '').toUpperCase() || undefined,
      });
      if (existing) {
        if (existing.category !== department) throw new Error(`الكود ${code} مستخدم في قسم آخر`);
        await updateMedicalService(existing._id, { nameAr, price, active, categoryId: cat._id, description: row.description, attributes }, user);
        report.updated += 1;
      } else {
        await createMedicalService({ department, code: code || undefined, nameAr, price, active, categoryId: cat._id, description: row.description, attributes }, user);
        report.created += 1;
      }
    } catch (err) {
      report.errors.push({ line, message: err.message });
    }
  }
  await audit({ user }, 'MEDICAL_SERVICES_IMPORTED', 'Service', department, { created: report.created, updated: report.updated, errors: report.errors.length });
  return report;
}
