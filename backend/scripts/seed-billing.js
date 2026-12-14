import 'dotenv/config';
import mongoose from 'mongoose';
import Service from '../models/Service.js';
import { DEFAULT_BILLING_CONFIG } from '../services/serviceCatalogService.js';
import { getSetting, setSetting } from '../services/settingsService.js';

const DEFAULT_SERVICES = [
  { code: 'CONSULT', nameAr: 'كشف', category: 'CONSULTATION', defaultPrice: 0, needsPricing: true, order: 1 },
  { code: 'FOLLOWUP', nameAr: 'كشف إعادة', category: 'FOLLOW_UP', defaultPrice: 0, needsPricing: true, followUpWindowDays: 10, order: 2 },
  { code: 'ULTRASOUND', nameAr: 'سونار', category: 'ULTRASOUND', defaultPrice: 0, needsPricing: true, order: 3 },
  { code: 'LAB', nameAr: 'تحاليل', category: 'LAB', defaultPrice: 0, needsPricing: true, order: 4 },
  { code: 'RADIOLOGY', nameAr: 'أشعة', category: 'RADIOLOGY', defaultPrice: 0, needsPricing: true, order: 5 },
  { code: 'PROCEDURE', nameAr: 'إجراء', category: 'PROCEDURE', defaultPrice: 0, needsPricing: true, order: 6 },
];

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);

  const insertedServices = [];
  for (const svc of DEFAULT_SERVICES) {
    const exists = await Service.findOne({ code: svc.code }).lean();
    if (!exists) {
      await Service.create(svc);
      insertedServices.push(svc.code);
    }
  }

  let configCreated = false;
  const cfg = await getSetting('billing.config');
  if (!cfg) {
    await setSetting('billing.config', DEFAULT_BILLING_CONFIG, null);
    configCreated = true;
  }

  console.log(JSON.stringify({ insertedServices, configCreated }));
  await mongoose.connection.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('seed:billing failed:', err.message);
  try { await mongoose.connection.close(); } catch {}
  process.exit(1);
});
