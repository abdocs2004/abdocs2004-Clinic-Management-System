// ترحيل بيانات تحديث الاستقبال والمدفوعات (آمن للتكرار):
//  1) المدفوعات القديمة (CARD / TRANSFER) -> محفظة إلكترونية
//  2) اسم الموظف في الورديات القديمة = اسم حساب الكاشير
//  3) نوع الزيارة الافتراضي = كشف
//  4) مدة إعادة الكشف من الإعداد القديم -> خدمات «إعادة الكشف» في الكتالوج
//  5) ملفات التعويضات: نسبة الربح من قاعدة «الكشف» القديمة (أو أول قاعدة) وحذف rules
//  6) نوع مستندات المرفقات القديمة = UPLOAD
// الاستخدام: npm run migrate:reception-update [-- --dry-run]
import 'dotenv/config';
import mongoose from 'mongoose';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const report = {};

  const legacyFilter = { method: { $in: ['CARD', 'TRANSFER'] } };
  report.legacyPayments = await db.collection('payments').countDocuments(legacyFilter);
  if (!dryRun && report.legacyPayments) {
    await db.collection('payments').updateMany(legacyFilter, { $set: { method: 'WALLET', walletProvider: 'OTHER' } });
  }

  const shifts = await db.collection('cashshifts').find({ employeeName: { $exists: false } }).toArray();
  report.shiftsWithoutEmployee = shifts.length;
  if (!dryRun) {
    for (const s of shifts) {
      const user = await db.collection('users').findOne({ _id: s.cashier }, { projection: { name: 1 } });
      await db.collection('cashshifts').updateOne({ _id: s._id }, { $set: { employeeName: user?.name || 'غير محدد' } });
    }
  }

  const visitFilter = { visitType: { $exists: false } };
  report.visitsWithoutType = await db.collection('visits').countDocuments(visitFilter);
  if (!dryRun && report.visitsWithoutType) {
    await db.collection('visits').updateMany(visitFilter, { $set: { visitType: 'CONSULTATION' } });
  }

  const cfgDoc = await db.collection('settings').findOne({ key: 'billing.config' });
  const oldWindow = Number(cfgDoc?.value?.followUpWindowDays);
  const window = Number.isFinite(oldWindow) && oldWindow > 0 ? oldWindow : 14;
  const svcFilter = { category: 'FOLLOW_UP', $or: [{ followUpWindowDays: { $exists: false } }, { followUpWindowDays: 0 }] };
  report.followUpServices = await db.collection('services').countDocuments(svcFilter);
  if (!dryRun) {
    if (report.followUpServices) await db.collection('services').updateMany(svcFilter, { $set: { followUpWindowDays: window } });
    if (cfgDoc && cfgDoc.value && 'followUpWindowDays' in cfgDoc.value) {
      await db.collection('settings').updateOne({ key: 'billing.config' }, { $unset: { 'value.followUpWindowDays': '' } });
    }
  }

  const profiles = await db.collection('compensationprofiles').find({ rules: { $exists: true } }).toArray();
  report.compensationProfiles = profiles.length;
  if (!dryRun) {
    for (const p of profiles) {
      const rule = (p.rules || []).find((r) => r.category === 'CONSULTATION') || (p.rules || [])[0];
      await db.collection('compensationprofiles').updateOne(
        { _id: p._id },
        { $set: { profitPercentBp: p.profitPercentBp ?? rule?.percentBp ?? 0 }, $unset: { rules: '' } }
      );
    }
  }

  const attFilter = { docType: { $exists: false } };
  report.attachmentsWithoutType = await db.collection('patientattachments').countDocuments(attFilter);
  if (!dryRun && report.attachmentsWithoutType) {
    await db.collection('patientattachments').updateMany(attFilter, { $set: { docType: 'UPLOAD' } });
  }

  console.log(JSON.stringify({ dryRun, ...report }, null, 2));
  await mongoose.connection.close();
}

run().catch(async (err) => {
  console.error('migration failed:', err.message);
  try { await mongoose.connection.close(); } catch { /* ignore */ }
  process.exit(1);
});
