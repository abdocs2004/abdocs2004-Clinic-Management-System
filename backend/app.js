import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import { databaseReadyState } from './config/database.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import patientRoutes from './routes/patients.js';
import visitRoutes from './routes/visits.js';
import prescriptionRoutes from './routes/prescriptions.js';
import queueRoutes from './routes/queue.js';
import dashboardRoutes from './routes/dashboard.js';
import pharmacyRoutes from './routes/pharmacy.js';
import specialtyRoutes from './routes/specialties.js';
import radiologyRoutes from './routes/radiology.js';
import adminRoutes from './routes/admin.js';
import payrollRoutes from './routes/payroll.js';
import roomRoutes from './routes/rooms.js';
import eventRoutes from './routes/events.js';
import displayRoutes from './routes/display.js';
import clinicRoutes from './routes/clinic.js';
import dentalRoutes from './routes/dental.js';
import billingRoutes from './routes/billing.js';
import accountingRoutes from './routes/accounting.js';
import labRoutes from './routes/lab.js';
import medicalCatalogRoutes from './routes/medicalCatalog.js';
import medicalOrderRoutes from './routes/medicalOrders.js';
import documentRoutes from './routes/documents.js';
import medicalReportRoutes from './routes/medicalReports.js';
import referralRoutes from './routes/referrals.js';
import paymentRoutes from './routes/payments.js';
import { stats as realtimeStats } from './services/realtimeHub.js';

import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { getClinicTimezone } from './utils/clock.js';

if (!process.env.JWT_SECRET) {
  throw new Error('متغير البيئة JWT_SECRET مطلوب لتشغيل الخادم');
}
if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
  throw new Error('يجب أن لا يقل طول JWT_SECRET عن 32 حرفًا في بيئة الإنتاج');
}

function parseTrustProxy(value) {
  if (!value || value === 'false' || value === '0') return false;
  if (value === 'true') return true;
  const num = Number(value);
  return Number.isNaN(num) ? value : num;
}

const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const corsOrigins = allowedOrigins.length > 0 ? allowedOrigins : ['http://localhost:3000'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  }
}));
app.use(express.json({ limit: '100kb' }));
app.use(mongoSanitize());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });

const healthCheck = (req, res) => res.json({
  success: true,
  service: 'clinic-api',
  time: new Date().toISOString(),
  timezone: getClinicTimezone(),
  realtime: realtimeStats()
});
const readinessCheck = (req, res) => {
  const state = databaseReadyState();
  const ready = state === 1;
  res.status(ready ? 200 : 503).json({ success: ready, database: ['disconnected', 'connected', 'connecting', 'disconnecting'][state] || 'unknown' });
};

app.get('/health', healthCheck);
app.get('/ready', readinessCheck);
app.get('/api/health', healthCheck);
app.get('/api/health/ready', readinessCheck);

app.use('/api/v1/auth', authLimiter, authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/patients', patientRoutes);
app.use('/api/v1/visits', visitRoutes);
app.use('/api/v1/prescriptions', prescriptionRoutes);
app.use('/api/v1/queue', queueRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/pharmacy', pharmacyRoutes);
app.use('/api/v1/specialties', specialtyRoutes);
app.use('/api/v1/radiology', radiologyRoutes);
app.use('/api/v1/rooms', roomRoutes);
app.use('/api/v1/lab', labRoutes);
app.use('/api/v1/medical-catalog', medicalCatalogRoutes);
app.use('/api/v1/medical-orders', medicalOrderRoutes);
app.use('/api/v1/documents', documentRoutes);
app.use('/api/v1/medical-reports', medicalReportRoutes);
app.use('/api/v1/referrals', referralRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/events', eventRoutes);
app.use('/api/v1/display', displayRoutes);
app.use('/api/v1', clinicRoutes);
app.use('/api/v1', dentalRoutes);
app.use('/api/v1', billingRoutes);
app.use('/api/v1', accountingRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/payroll', payrollRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
