import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import Visit from '../models/Visit.js';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  await connectDatabase();

  const missing = await Visit.find({ queuedAt: { $exists: false } }).select('_id createdAt');
  let updated = 0;

  for (const v of missing) {
    updated += 1;
    if (!dryRun) {
      await Visit.updateOne({ _id: v._id, queuedAt: { $exists: false } }, { $set: { queuedAt: v.createdAt || new Date() } });
    }
  }

  console.log(`Backfill queue fields (${dryRun ? 'DRY-RUN' : 'APPLIED'}):`);
  console.log(`- Missing queuedAt: ${missing.length}`);
  console.log(`- ${dryRun ? 'Would update' : 'Updated'}: ${updated}`);

  await mongoose.connection.close();
  process.exit(0);
}

run().catch((err) => {
  console.error('Backfill queue failed:', err);
  process.exit(1);
});
