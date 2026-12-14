import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import Patient from '../models/Patient.js';
import { normalizePhone } from '../utils/phone.js';

const dryRun = process.argv.includes('--dry-run');

async function run() {
  await connectDatabase();

  const patients = await Patient.find({});
  let scanned = 0;
  let updated = 0;
  let skipped = 0;
  let unnormalizable = 0;

  for (const patient of patients) {
    scanned += 1;
    const normalized = normalizePhone(patient.phone);
    if (!normalized) {
      unnormalizable += 1;
      continue;
    }
    if (patient.phoneNormalized === normalized) {
      skipped += 1;
      continue;
    }

    updated += 1;
    if (dryRun) {
      console.log(`[DRY-RUN] ${patient.serialNumber} (${patient._id}): ${patient.phone} -> ${normalized}`);
    } else {
      patient.phoneNormalized = normalized;
      await patient.save();
    }
  }

  console.log(`\nBackfill summary (${dryRun ? 'DRY-RUN' : 'APPLIED'}):`);
  console.log(`- Scanned: ${scanned}`);
  console.log(`- ${dryRun ? 'Would update' : 'Updated'}: ${updated}`);
  console.log(`- Already up-to-date: ${skipped}`);
  console.log(`- Could not normalize (<7 digits): ${unnormalizable}`);

  await mongoose.connection.close();
  process.exit(0);
}

run().catch((error) => {
  console.error('Backfill failed:', error);
  process.exit(1);
});
