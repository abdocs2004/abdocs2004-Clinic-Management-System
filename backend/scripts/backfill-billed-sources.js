import 'dotenv/config';
import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import BilledSource from '../models/BilledSource.js';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);

  const invoices = await Invoice.find({
    status: { $ne: 'VOID' },
    'lines.source.type': 'DENTAL_ENTRY',
  })
    .select('_id lines.source')
    .lean();

  let created = 0;
  let skipped = 0;

  for (const inv of invoices) {
    for (const line of inv.lines || []) {
      if (line.source?.type !== 'DENTAL_ENTRY' || !line.source?.id) continue;
      const exists = await BilledSource.exists({
        sourceType: 'DENTAL_ENTRY',
        sourceId: line.source.id,
        active: true,
      });
      if (exists) {
        skipped += 1;
        continue;
      }
      if (!dryRun) {
        try {
          await BilledSource.create({
            sourceType: 'DENTAL_ENTRY',
            sourceId: line.source.id,
            invoice: inv._id,
            active: true,
          });
          created += 1;
        } catch (err) {
          if (err.code === 11000) skipped += 1;
          else throw err;
        }
      } else {
        created += 1;
      }
    }
  }

  console.log(JSON.stringify({ dryRun, created, skipped }));
  await mongoose.connection.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('backfill:billed failed:', err.message);
  try { await mongoose.connection.close(); } catch {}
  process.exit(1);
});
