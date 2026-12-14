import 'dotenv/config';
import mongoose from 'mongoose';
import DentalProcedure from '../models/DentalProcedure.js';
import Specialty from '../models/Specialty.js';

const DEFAULT_PROCEDURES = [
  { code: 'EXTRACTION', nameAr: 'خلع', dentition: 'BOTH', resultStatus: 'MISSING', order: 1 },
  { code: 'FILLING', nameAr: 'حشوة', dentition: 'BOTH', resultStatus: 'FILLED', order: 2 },
  { code: 'ROOT_CANAL', nameAr: 'علاج عصب', dentition: 'PERMANENT', resultStatus: 'ROOT_CANAL_DONE', order: 3 },
  { code: 'CROWN', nameAr: 'تاج / كراون', dentition: 'PERMANENT', resultStatus: 'CROWNED', order: 4 },
  { code: 'IMPLANT', nameAr: 'زراعة سن', dentition: 'PERMANENT', resultStatus: 'IMPLANT', order: 5 },
  { code: 'SEALANT', nameAr: 'سيلانت', dentition: 'BOTH', resultStatus: 'SEALED', order: 6 },
  { code: 'MISSING_PRIOR', nameAr: 'سن مفقود سابقًا', dentition: 'BOTH', resultStatus: 'MISSING', order: 7 },
  { code: 'SSC', nameAr: 'تاج ستانلس ستيل', dentition: 'PRIMARY', resultStatus: 'CROWNED', order: 8 },
  { code: 'PULPOTOMY', nameAr: 'بتر لب', dentition: 'PRIMARY', resultStatus: 'TREATED', order: 9 },
  { code: 'PULPECTOMY', nameAr: 'استئصال لب', dentition: 'PRIMARY', resultStatus: 'TREATED', order: 10 },
  { code: 'SCALING', nameAr: 'تنظيف وتقليح اللثة', dentition: 'BOTH', scope: 'MOUTH', resultStatus: 'NONE', order: 11 },
  { code: 'WHITENING', nameAr: 'تبييض الأسنان', dentition: 'BOTH', scope: 'MOUTH', resultStatus: 'NONE', order: 12 },
  { code: 'CHECKUP', nameAr: 'فحص دوري', dentition: 'BOTH', scope: 'MOUTH', resultStatus: 'NONE', order: 13 },
];

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);

  const insertedProcedures = [];
  for (const proc of DEFAULT_PROCEDURES) {
    const exists = await DentalProcedure.findOne({ code: proc.code }).lean();
    if (!exists) {
      await DentalProcedure.create(proc);
      insertedProcedures.push(proc.code);
    }
  }

  let specialtyAction = 'unchanged';
  const existingDental = await Specialty.findOne({ uiProfile: 'DENTAL' }).lean();
  if (!existingDental) {
    const byName = await Specialty.findOne({ name: 'أسنان' });
    if (byName) {
      byName.uiProfile = 'DENTAL';
      await byName.save();
      specialtyAction = 'updated_existing_asnan';
    } else {
      await Specialty.create({
        name: 'أسنان',
        code: 'DENT',
        queuePrefix: 'س',
        uiProfile: 'DENTAL',
        active: true,
      });
      specialtyAction = 'created_asnan';
    }
  }

  console.log(JSON.stringify({ insertedProcedures, specialtyAction }));
  await mongoose.connection.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('seed:dental failed:', err.message);
  try { await mongoose.connection.close(); } catch {}
  process.exit(1);
});
