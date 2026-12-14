// ترحيل: إلغاء الورديات اليدوية وربط العمليات بحسابات الموظفين + هوية مركز تراست الطبي (آمن للتكرار):
//  1) Visit.registeredBy للزيارات القديمة من منشئ فاتورة الزيارة (إن وُجدت)
//  2) إقفال أي ورديات مفتوحة قديمة (قبل اليوم) إقفالًا تلقائيًا بدون فروقات
//  3) اسم/عنوان المركز: إن كان الاسم القديم أو فارغًا يصبح "مركز تراست الطبي | Trust Medical Center"
// الاستخدام: npm run migrate:employee-attribution [-- --dry-run]
import 'dotenv/config';
import mongoose from 'mongoose';
import { BRAND } from '../config/brand.js';
import { dayKey } from '../utils/clock.js';
import CashShift from '../models/CashShift.js';
import { autoCloseDrawer } from '../services/shiftService.js';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const report = {};

  // 1) تسجيل الزيارات القديمة
  const visits = await db.collection('visits').find({ registeredBy: { $exists: false } }, { projection: { _id: 1 } }).toArray();
  report.visitsWithoutRegistrar = visits.length;
  let linked = 0;
  for (const v of visits) {
    const inv = await db.collection('invoices').findOne({ visit: v._id, createdBy: { $exists: true } }, { sort: { createdAt: 1 }, projection: { createdBy: 1 } });
    if (inv?.createdBy) {
      linked += 1;
      if (!dryRun) await db.collection('visits').updateOne({ _id: v._id }, { $set: { registeredBy: inv.createdBy } });
    }
  }
  report.visitsLinkedFromInvoices = linked;

  // 2) ورديات مفتوحة قديمة
  const today = dayKey(new Date());
  const stale = (await CashShift.find({ status: 'OPEN' })).filter((s) => dayKey(new Date(s.openedAt)) < today);
  report.staleOpenShifts = stale.length;
  if (!dryRun) for (const s of stale) await autoCloseDrawer(s);

  // 3) الهوية
  const settings = db.collection('settings');
  const prof = await settings.findOne({ key: 'clinic.profile' });
  const legacy = (n) => !n || n === 'نظام عيادة الحياة';
  const cur = prof?.value || {};
  report.brandUpdate = legacy(cur.name) || !cur.address;
  if (!dryRun && report.brandUpdate) {
    const value = { ...cur, name: legacy(cur.name) ? BRAND.name : cur.name, address: cur.address || BRAND.address, phone: cur.phone || '', currency: cur.currency || 'ج.م' };
    await settings.updateOne({ key: 'clinic.profile' }, { $set: { key: 'clinic.profile', value } }, { upsert: true });
  }
  const nm = await settings.findOne({ key: 'clinic.name' });
  if (!dryRun && nm && legacy(nm.value)) await settings.updateOne({ key: 'clinic.name' }, { $set: { value: BRAND.name } });

  console.log(JSON.stringify({ dryRun, ...report }, null, 2));
  await mongoose.connection.close();
}

run().catch(async (err) => {
  console.error('migration failed:', err.message);
  try { await mongoose.connection.close(); } catch { /* ignore */ }
  process.exit(1);
});
