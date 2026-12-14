import 'dotenv/config';
import mongoose from 'mongoose';
import { executeBackup } from '../services/backupService.js';

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);

  const trigger = process.env.BACKUP_TRIGGER || 'MANUAL';
  const note = process.env.BACKUP_NOTE || '';
  const actorId = process.env.BACKUP_ACTOR_ID || null;

  await executeBackup({ trigger, note, actorId });
  await mongoose.connection.close();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('Backup runner failed:', err.message);
  try {
    await mongoose.connection.close();
  } catch {}
  process.exit(1);
});
