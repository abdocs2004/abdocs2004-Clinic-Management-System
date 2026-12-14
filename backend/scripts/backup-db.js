import 'dotenv/config';
import mongoose from 'mongoose';
import { executeBackup } from '../services/backupService.js';

function getArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);

  const trigger = getArg('trigger') || 'CLI';
  const note = getArg('note') || '';

  const result = await executeBackup({ trigger, note, actorId: null });
  console.log(`Backup ${result.status}: ${result.fileName} (${result.sizeBytes} bytes)`);
  if (result.countDiffs) {
    console.log('Count diffs during backup:', JSON.stringify(result.countDiffs));
  }
  await mongoose.connection.close();
  process.exit(result.status === 'OK' ? 0 : 1);
}

run().catch(async (err) => {
  console.error('Backup failed:', err.message);
  try {
    await mongoose.connection.close();
  } catch {}
  process.exit(1);
});
