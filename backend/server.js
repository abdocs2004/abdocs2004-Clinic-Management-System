import 'dotenv/config';
import app from './app.js';
import { connectDatabase } from './config/database.js';
import { closeStaleVisits } from './utils/staleVisits.js';
import { startBackupScheduler } from './services/backupScheduler.js';
import { cleanupStaleTmpFiles } from './services/displayMediaService.js';

const port = Number(process.env.PORT || 5000);
const host = process.env.HOST || '0.0.0.0';

if (process.env.NODE_ENV !== 'test') {
  connectDatabase()
    .then(() => {
      closeStaleVisits().catch((err) => console.error('Failed to close stale visits on startup:', err));
      const staleVisitsTimer = setInterval(() => {
        closeStaleVisits().catch((err) => console.error('Failed to close stale visits:', err));
      }, 60 * 60 * 1000);
      staleVisitsTimer.unref();

      const stopBackupScheduler = startBackupScheduler();
      cleanupStaleTmpFiles().catch((err) => console.error('Failed to clean tmp uploads:', err));

      const server = app.listen(port, host, () => console.log(`Clinic API listening on ${host}:${port}`));
      server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 900000);

      const shutdown = (signal) => {
        console.log(`${signal} received, shutting down gracefully`);
        clearInterval(staleVisitsTimer);
        stopBackupScheduler();
        server.close(async () => {
          const mongoose = (await import('mongoose')).default;
          await mongoose.connection.close();
          console.log('HTTP server and MongoDB connection closed');
          process.exit(0);
        });
        setTimeout(() => process.exit(1), 10000).unref();
      };
      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((error) => {
      console.error(`Database connection failed: ${error.message}`);
      process.exit(1);
    });
}

export default app;
