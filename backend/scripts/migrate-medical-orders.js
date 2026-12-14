// ترحيل كتالوج الخدمات الطبية وطلبات المعمل/الأشعة (آمن للتكرار):
//  1) تصنيفات المعمل/الأشعة الافتراضية (إن لم توجد)
//  2) طلبات قديمة بحالتي REQUESTED / ACCEPTED -> PAID (كانت قيد التنفيذ قبل ربط الدفع فلا تُعطَّل)
//  3) الاسم المعروض للطلبات القديمة (serviceName) من النص الحر القديم
//  4) إزالة حقلي القبول القديمين (acceptedBy / acceptedAt)
// الاستخدام: npm run migrate:medical-orders [-- --dry-run]
import 'dotenv/config';
import mongoose from 'mongoose';
import { ensureDefaultCategories } from '../services/medicalCatalogService.js';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const report = {};

  report.categories = await db.collection('medicalservicecategories').countDocuments();
  if (!dryRun) await ensureDefaultCategories();

  for (const [coll, nameField] of [['labrequests', 'testType'], ['radiologyrequests', 'examType']]) {
    const legacy = { status: { $in: ['REQUESTED', 'ACCEPTED'] } };
    report[`${coll}LegacyOpen`] = await db.collection(coll).countDocuments(legacy);
    const noName = { serviceName: { $exists: false } };
    report[`${coll}WithoutName`] = await db.collection(coll).countDocuments(noName);
    if (!dryRun) {
      await db.collection(coll).updateMany(legacy, { $set: { status: 'PAID', paidAt: new Date() } });
      const docs = await db.collection(coll).find(noName).project({ [nameField]: 1 }).toArray();
      for (const d of docs) {
        await db.collection(coll).updateOne({ _id: d._id }, { $set: { serviceName: d[nameField] || 'خدمة' } });
      }
      await db.collection(coll).updateMany({}, { $unset: { acceptedBy: '', acceptedAt: '' } });
    }
  }

  report.medicalServicesWithoutCategory = await db.collection('services').countDocuments({
    category: { $in: ['LAB', 'RADIOLOGY'] }, medicalCategory: { $exists: false },
  });

  console.log(JSON.stringify({ dryRun, ...report }, null, 2));
  await mongoose.connection.close();
}

run().catch(async (err) => {
  console.error('migration failed:', err.message);
  try { await mongoose.connection.close(); } catch { /* ignore */ }
  process.exit(1);
});
