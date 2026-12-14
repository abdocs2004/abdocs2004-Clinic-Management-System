import 'dotenv/config';
import path from 'node:path';
import { verifyBackupArchive } from '../services/backupService.js';

function getArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}

async function main() {
  const fileArg = getArg('file');
  if (!fileArg) {
    throw new Error('Missing --file=<path-to-archive>');
  }
  const archivePath = path.resolve(fileArg);
  const res = await verifyBackupArchive(archivePath, process.env.BACKUP_PASSPHRASE, null);
  console.log('Verification OK:', {
    file: path.basename(archivePath),
    sha256: res.sha256,
    database: res.manifest.database,
    collections: res.manifest.collections,
    uploads: res.manifest.uploads,
  });
  process.exit(0);
}

main().catch((err) => {
  console.error('Verification FAILED:', err.message);
  process.exit(1);
});
