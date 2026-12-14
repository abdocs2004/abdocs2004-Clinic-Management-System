import ExcelJS from 'exceljs';
import Patient from '../models/Patient.js';
import Visit from '../models/Visit.js';
import { publicPatient } from '../utils/sanitize.js';
import { safeSearchRegex } from '../utils/regex.js';
import { toLatinDigits } from '../utils/phone.js';
import { getClinicProfileData } from './documentService.js';

const GENDER = { MALE: 'ذكر', FEMALE: 'أنثى', OTHER: 'آخر' };
const MAX_ROWS = 50000;

// يبني ملف Excel بمرضى المركز (حسب البحث والحالة). للمدير فقط.
export async function buildPatientsWorkbook({ q = '', active = 'all' } = {}) {
  const filter = {};
  if (active !== 'all') filter.active = active !== 'false';
  if (q) {
    const regex = safeSearchRegex(q);
    const or = [{ fullName: regex }, { serialNumber: regex }, { phone: regex }];
    const digits = toLatinDigits(q).replace(/\D/g, '');
    if (digits.length >= 5) or.push({ phoneNormalized: safeSearchRegex(digits) });
    filter.$or = or;
  }
  const patients = await Patient.find(filter).sort({ createdAt: -1 }).limit(MAX_ROWS).lean();
  const stats = await Visit.aggregate([
    { $match: { patient: { $in: patients.map((p) => p._id) }, status: { $ne: 'CANCELLED' } } },
    { $group: { _id: '$patient', visits: { $sum: 1 }, last: { $max: '$visitDate' } } },
  ]);
  const byPatient = new Map(stats.map((s) => [String(s._id), s]));
  const clinic = await getClinicProfileData();

  const wb = new ExcelJS.Workbook();
  wb.creator = clinic.name;
  wb.created = new Date();
  const ws = wb.addWorksheet('المرضى', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'الرقم الطبي', key: 'serial', width: 14 },
    { header: 'الاسم', key: 'name', width: 30 },
    { header: 'الهاتف', key: 'phone', width: 16 },
    { header: 'العمر', key: 'age', width: 8 },
    { header: 'النوع', key: 'gender', width: 8 },
    { header: 'العنوان', key: 'address', width: 30 },
    { header: 'نسبة الخصم %', key: 'discount', width: 12 },
    { header: 'سبب الخصم', key: 'note', width: 22 },
    { header: 'تاريخ التسجيل', key: 'created', width: 14 },
    { header: 'الحالة', key: 'status', width: 10 },
    { header: 'عدد الزيارات', key: 'visits', width: 12 },
    { header: 'آخر زيارة', key: 'last', width: 14 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B7285' } };
  ws.getRow(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const textCell = (v) => (/^[=+\-@\t\r]/.test(String(v ?? '')) ? `'${v}` : (v ?? ''));
  for (const p of patients) {
    const s = byPatient.get(String(p._id));
    ws.addRow({
      serial: p.serialNumber,
      name: textCell(p.fullName),
      phone: textCell(p.phone),
      age: publicPatient(p).age ?? '',
      gender: GENDER[p.gender] || '',
      address: textCell(p.address || ''),
      discount: p.discountPercent || 0,
      note: textCell(p.discountNote || ''),
      created: p.createdAt ? new Date(p.createdAt) : '',
      status: p.active ? 'فعّال' : 'معطّل',
      visits: s?.visits || 0,
      last: s?.last ? new Date(s.last) : '',
    });
  }
  ws.getColumn('created').numFmt = 'yyyy-mm-dd';
  ws.getColumn('last').numFmt = 'yyyy-mm-dd';
  ws.getColumn('phone').numFmt = '@';
  ws.autoFilter = { from: 'A1', to: 'L1' };
  return { workbook: wb, count: patients.length };
}
