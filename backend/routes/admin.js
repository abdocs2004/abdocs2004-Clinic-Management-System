import fs from 'node:fs';
import crypto from 'node:crypto';
import multer from 'multer';
import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import {
  createDoctorSchema, updateDoctorSchema, statusSchema, resetPasswordSchema, createUserSchema, updateUserSchema,
  updateDisplaySettingsSchema,
  updateBackupConfigSchema,
  testExtraDirSchema,
  updateDisplayMediaSchema,
  reorderDisplayMediaSchema,
  updateDisplayConfigSchema
} from '../validators/adminValidators.js';
import { getDisplaySettings, generateDisplayKey, updateDisplaySettings } from '../controllers/displayController.js';
import {
  listAdminDisplayMedia,
  uploadDisplayMedia,
  updateDisplayMedia,
  reorderDisplayMedia,
  deleteDisplayMedia,
  putDisplayConfig
} from '../controllers/displayMediaController.js';
import { getDisplayTmpDir, getMediaLimits } from '../services/displayMediaService.js';
import {
  getBackupStatus,
  listBackups,
  runBackup,
  putBackupConfig,
  postTestExtraDir,
  downloadBackup
} from '../controllers/backupController.js';
import { forceCloseVisitSchema } from '../validators/visitValidators.js';
import {
  dashboard, analyticsOverview, patientAnalytics, visitAnalytics, doctorAnalytics,
  specialtyAnalytics, radiologyAnalytics, pharmacyAnalytics,
  listDoctors, getDoctor, createDoctor, updateDoctor, setDoctorStatus, resetDoctorPassword, deleteDoctor,
  getAuditLogs, getAuditActions, getStuckVisits, forceCloseStuckVisit
} from '../controllers/adminController.js';
import { listUsers, createUser, updateUser, setUserActive, resetPassword } from '../controllers/userController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

// Every route in this router requires ADMIN - RECEPTIONIST, DOCTOR,
// PHARMACIST and RADIOLOGY must all receive 403 here (section 32).
const router = Router();
router.use(authenticate, can('admin:manage'));

router.get('/dashboard', dashboard);
router.get('/analytics', analyticsOverview);
router.get('/analytics/patients', patientAnalytics);
router.get('/analytics/visits', visitAnalytics);
router.get('/analytics/doctors', doctorAnalytics);
router.get('/analytics/specialties', specialtyAnalytics);
router.get('/analytics/radiology', radiologyAnalytics);
router.get('/analytics/pharmacy', pharmacyAnalytics);

router.get('/doctors', listDoctors);
router.post('/doctors', validate({ body: createDoctorSchema }), createDoctor);
router.get('/doctors/:id', validateObjectId('id'), getDoctor);
router.put('/doctors/:id', validateObjectId('id'), validate({ body: updateDoctorSchema }), updateDoctor);
router.patch('/doctors/:id/status', validateObjectId('id'), validate({ body: statusSchema }), setDoctorStatus);
router.patch('/doctors/:id/reset-password', validateObjectId('id'), validate({ body: resetPasswordSchema }), resetDoctorPassword);
router.delete('/doctors/:id', validateObjectId('id'), deleteDoctor);

router.get('/users', listUsers);
router.post('/users', validate({ body: createUserSchema }), createUser);
router.patch('/users/:id', validateObjectId('id'), validate({ body: updateUserSchema }), updateUser);
router.delete('/users/:id', validateObjectId('id'), deleteEntity('user'));
router.patch('/users/:id/status', validateObjectId('id'), validate({ body: statusSchema }), setUserActive);
router.patch('/users/:id/reset-password', validateObjectId('id'), validate({ body: resetPasswordSchema }), resetPassword);

router.get('/audit-logs', can('audit:read'), getAuditLogs);
router.get('/audit-logs/actions', can('audit:read'), getAuditActions);

router.get('/visits/stuck', can('visits:force-close'), getStuckVisits);
router.post('/visits/:id/force-close', validateObjectId('id'), can('visits:force-close'), validate({ body: forceCloseVisitSchema }), forceCloseStuckVisit);

router.get('/display-settings', can('settings:display'), getDisplaySettings);
router.post('/display-settings/key', can('settings:display'), generateDisplayKey);
router.patch('/display-settings', can('settings:display'), validate({ body: updateDisplaySettingsSchema }), updateDisplaySettings);

const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const tmpDir = getDisplayTmpDir();
      fs.mkdirSync(tmpDir, { recursive: true });
      cb(null, tmpDir);
    },
    filename: (req, file, cb) => {
      cb(null, `${crypto.randomUUID()}.upload`);
    }
  }),
  limits: {
    fileSize: Math.max(getMediaLimits().maxImageBytes, getMediaLimits().maxVideoBytes)
  }
});

router.get('/display-media', can('settings:display'), listAdminDisplayMedia);
router.post('/display-media', can('settings:display'), mediaUpload.single('file'), uploadDisplayMedia);
router.put('/display-media/order', can('settings:display'), validate({ body: reorderDisplayMediaSchema }), reorderDisplayMedia);
router.patch('/display-media/:id', can('settings:display'), validate({ body: updateDisplayMediaSchema }), updateDisplayMedia);
router.delete('/display-media/:id', can('settings:display'), deleteDisplayMedia);
router.put('/display-config', can('settings:display'), validate({ body: updateDisplayConfigSchema }), putDisplayConfig);

router.get('/backups/status', can('backups:read'), getBackupStatus);
router.get('/backups', can('backups:read'), listBackups);
router.post('/backups/run', can('backups:run'), runBackup);
router.put('/backups/config', can('backups:configure'), validate({ body: updateBackupConfigSchema }), putBackupConfig);
router.post('/backups/config/test-extra-dir', can('backups:configure'), validate({ body: testExtraDirSchema }), postTestExtraDir);
router.get('/backups/:id/download', can('backups:download'), downloadBackup);

export default router;
