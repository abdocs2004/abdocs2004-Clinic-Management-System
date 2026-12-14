import 'dotenv/config';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as tar from 'tar';
import mongoose from 'mongoose';
import { EJSON } from 'bson';
import {
  decryptFileStream,
  executeBackup,
  getUploadsDir,
  verifyBackupArchive,
} from '../services/backupService.js';

function getArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}

const fileArg = getArg('file');
const dirArg = getArg('dir');
const confirmDb = getArg('confirm-db');
const targetDbName = getArg('target-db');
const forceDrop = process.argv.includes('--force-drop');
const dryRun = process.argv.includes('--dry-run');

async function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  await fsp.mkdir(dest, { recursive: true });
  for (const entry of await fsp.readdir(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) await copyDirRecursive(srcPath, destPath);
    else if (entry.isFile()) await fsp.copyFile(srcPath, destPath);
  }
}

async function prepareSourceDir() {
  if (fileArg) {
    const archivePath = path.resolve(fileArg);
    const verified = await verifyBackupArchive(archivePath, process.env.BACKUP_PASSPHRASE, null);
    const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'clinic-restore-'));
    let tarPath = archivePath;
    if (archivePath.endsWith('.enc')) {
      tarPath = path.join(tempDir, 'decrypted.tar.gz');
      await decryptFileStream(archivePath, tarPath, process.env.BACKUP_PASSPHRASE);
    }
    const extractDir = path.join(tempDir, 'extracted');
    await fsp.mkdir(extractDir, { recursive: true });
    await tar.x({ file: tarPath, cwd: extractDir });
    return {
      sourceDir: extractDir,
      manifest: verified.manifest,
      cleanup: () => fsp.rm(tempDir, { recursive: true, force: true }),
    };
  }

  if (dirArg) {
    const backupDir = path.resolve(dirArg);
    const manifestPath = path.join(backupDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) throw new Error(`manifest.json not found in ${backupDir}`);
    const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
    for (const [name, expectedCount] of Object.entries(manifest.collections || {})) {
      const filePath = path.join(backupDir, `${name}.jsonl`);
      if (!fs.existsSync(filePath)) throw new Error(`Missing backup file: ${filePath}`);
      const raw = (await fsp.readFile(filePath, 'utf8')).trim();
      const lines = raw ? raw.split('\n') : [];
      for (const line of lines) EJSON.parse(line);
      if (lines.length !== expectedCount) {
        throw new Error(`Count mismatch in ${name}.jsonl: expected ${expectedCount}, found ${lines.length}`);
      }
    }
    return { sourceDir: backupDir, manifest, cleanup: async () => {} };
  }

  throw new Error('Missing --file=<archive> or --dir=<legacy-backup-folder>');
}

async function run() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');

  const { sourceDir, manifest, cleanup } = await prepareSourceDir();
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const targetDb = targetDbName
      ? mongoose.connection.getClient().db(targetDbName)
      : mongoose.connection.db;
    const actualDbName = targetDb.databaseName;

    const existing = await targetDb.listCollections().toArray();
    let nonEmpty = false;
    for (const col of existing) {
      if ((await targetDb.collection(col.name).countDocuments()) > 0) {
        nonEmpty = true;
        break;
      }
    }

    const uploadsSrc = path.join(sourceDir, 'uploads');
    const uploadsDest = getUploadsDir();

    if (dryRun) {
      console.log('DRY RUN — no changes written:');
      console.log({
        targetDatabase: actualDbName,
        nonEmpty,
        collections: manifest.collections,
        uploads: manifest.uploads,
        uploadsDest,
      });
      await mongoose.connection.close();
      process.exit(0);
    }

    if (confirmDb !== actualDbName) {
      throw new Error(`--confirm-db=${actualDbName} is required to confirm target database`);
    }

    if (nonEmpty && !forceDrop) {
      throw new Error('Target database is not empty. Pass --force-drop to drop existing collections before restoring.');
    }

    if (nonEmpty && forceDrop) {
      console.log('Taking pre-restore safety backup...');
      await executeBackup({ trigger: 'PRE_UPDATE', note: 'pre-restore' });
      await targetDb.dropDatabase();
    }

    for (const [name, expectedCount] of Object.entries(manifest.collections || {})) {
      const filePath = path.join(sourceDir, `${name}.jsonl`);
      const raw = (await fsp.readFile(filePath, 'utf8')).trim();
      const docs = raw ? raw.split('\n').map((line) => EJSON.parse(line)) : [];
      if (docs.length !== expectedCount) {
        throw new Error(`Count mismatch in ${name}.jsonl: expected ${expectedCount}, found ${docs.length}`);
      }
      if (docs.length > 0) {
        await targetDb.collection(name).insertMany(docs);
      }
      console.log(`Restored ${name}: ${docs.length} documents`);
    }

    if (fs.existsSync(uploadsSrc)) {
      if (forceDrop && fs.existsSync(uploadsDest)) {
        await fsp.rm(uploadsDest, { recursive: true, force: true });
      }
      await copyDirRecursive(uploadsSrc, uploadsDest);
      console.log(`Restored uploads to ${uploadsDest}`);
    }

    if (Array.isArray(manifest.displayMedia) && manifest.displayMedia.length > 0 && !manifest.includeDisplayMedia) {
      console.log(`Note: ${manifest.displayMedia.length} display media items were excluded from archive and may need re-uploading.`);
    }

    await mongoose.connection.close();
    console.log('Restore completed successfully');
    process.exit(0);
  } finally {
    await cleanup();
  }
}

run().catch(async (err) => {
  console.error('Restore failed:', err.message);
  try {
    await mongoose.connection.close();
  } catch {}
  process.exit(1);
});
