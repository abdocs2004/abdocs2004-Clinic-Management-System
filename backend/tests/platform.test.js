import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-platform-suite-123456';

const mongoUri = process.env.MONGO_URI_TEST;
if (mongoUri) {
  const dbName = new URL(mongoUri).pathname.replace(/^\//, '').split('?')[0];
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run tests: database name "${dbName}" in MONGO_URI_TEST must end with "_test"`);
  }
}

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Specialty } = await import('../models/Specialty.js');
const { default: Patient } = await import('../models/Patient.js');
const { default: Visit } = await import('../models/Visit.js');
const { default: AuditLog } = await import('../models/AuditLog.js');

describe('Phase 1-B Platform Tools', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  let adminToken;
  let receptionToken;
  let docToken;
  let docUser;
  let receptionUser;
  let specialty;
  let patient;

  const loginAs = async (email, password = 'TestPassword123!') => {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    assert.equal(res.status, 200);
    return res.body.data.token;
  };

  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();

    specialty = await Specialty.create({ name: 'Internal Medicine', code: 'INT_P1B' });
    const password = 'TestPassword123!';
    await User.create({ name: 'Admin', email: 'admin@p1b.local', password, role: 'ADMIN' });
    receptionUser = await User.create({ name: 'Reception', email: 'reception@p1b.local', password, role: 'RECEPTIONIST' });
    docUser = await User.create({ name: 'Dr P1B', email: 'doc@p1b.local', password, role: 'DOCTOR', specialty: specialty._id });

    adminToken = await loginAs('admin@p1b.local');
    receptionToken = await loginAs('reception@p1b.local');
    docToken = await loginAs('doc@p1b.local');

    patient = await Patient.create({ serialNumber: 'CL-910001', fullName: 'Patient One', age: 30, phone: '01000000011' });
    await Patient.create({ serialNumber: 'CL-910002', fullName: 'Patient Two', age: 32, phone: '01000000012' });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('1. Zod rejects invalid bodies with 400 and Arabic message on 3 endpoints', async () => {
    const pRes = await request(app).post('/api/v1/patients').set('Authorization', `Bearer ${receptionToken}`).send({ phone: '010' });
    assert.equal(pRes.status, 400);
    assert.match(pRes.body.error, /خطأ في الحقل/);

    const vRes = await request(app).post('/api/v1/visits').set('Authorization', `Bearer ${receptionToken}`).send({});
    assert.equal(vRes.status, 400);
    assert.match(vRes.body.error, /خطأ في الحقل/);

    const sRes = await request(app).post('/api/v1/specialties').set('Authorization', `Bearer ${adminToken}`).send({ name: '' });
    assert.equal(sRes.status, 400);
    assert.match(sRes.body.error, /خطأ في الحقل/);
  });

  it('2. Pagination returns meta when requested and preserves old behavior without page/limit', async () => {
    const oldRes = await request(app).get('/api/v1/patients').set('Authorization', `Bearer ${receptionToken}`);
    assert.equal(oldRes.status, 200);
    assert.equal(oldRes.body.meta, undefined);
    assert.equal(oldRes.body.data.length, 2);

    const pagRes = await request(app).get('/api/v1/patients?page=1&limit=1').set('Authorization', `Bearer ${receptionToken}`);
    assert.equal(pagRes.status, 200);
    assert.equal(pagRes.body.data.length, 1);
    assert.deepEqual(pagRes.body.meta, { page: 1, limit: 1, total: 2, pages: 2 });
  });

  it('3. Change password rejects wrong current password, issues new token, and invalidates old token', async () => {
    const badRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${docToken}`)
      .send({ currentPassword: 'WrongPassword', newPassword: 'NewPassword123!' });
    assert.equal(badRes.status, 401);

    const okRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${docToken}`)
      .send({ currentPassword: 'TestPassword123!', newPassword: 'NewPassword123!' });
    assert.equal(okRes.status, 200);
    const newToken = okRes.body.data.token;
    assert.ok(newToken);

    // Wait 1.1s or test iat < passwordChangedAt (jwt iat is in seconds)
    const oldCheck = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${docToken}`);
    assert.equal(oldCheck.status, 401);

    const newCheck = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${newToken}`);
    assert.equal(newCheck.status, 200);
  });

  it('4. Admin password reset invalidates user old token', async () => {
    const resetRes = await request(app)
      .patch(`/api/v1/admin/users/${receptionUser._id}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: 'ResetPassword123!' });
    assert.equal(resetRes.status, 200);

    const oldRecCheck = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${receptionToken}`);
    assert.equal(oldRecCheck.status, 401);
  });

  it('5. Failed login is recorded in AuditLog without password in metadata', async () => {
    const failRes = await request(app).post('/api/v1/auth/login').send({ email: 'unknown@p1b.local', password: 'SuperSecretPassword' });
    assert.equal(failRes.status, 401);

    const log = await AuditLog.findOne({ action: 'LOGIN_FAILED' }).sort({ createdAt: -1 });
    assert.ok(log);
    assert.equal(log.metadata.email, 'unknown@p1b.local');
    assert.equal(log.metadata.password, undefined);
  });

  it('6. Audit logs endpoint is ADMIN-only (403 for others) and supports filters', async () => {
    const forbidden = await request(app).get('/api/v1/admin/audit-logs').set('Authorization', `Bearer ${adminToken.replace(/.$/, 'x')}`);
    assert.equal(forbidden.status, 401);

    const freshRecToken = await loginAs('reception@p1b.local', 'ResetPassword123!');
    const recAudit = await request(app).get('/api/v1/admin/audit-logs').set('Authorization', `Bearer ${freshRecToken}`);
    assert.equal(recAudit.status, 403);

    const adminAudit = await request(app).get('/api/v1/admin/audit-logs?action=LOGIN_FAILED&page=1&limit=10').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminAudit.status, 200);
    assert.ok(adminAudit.body.data.length >= 1);
    assert.ok(adminAudit.body.meta);
  });

  it('7. Force-close rejects today visit (409) and closes old IN_CONSULTATION visit with audit log', async () => {
    const todayVisit = await Visit.create({
      patient: patient._id,
      specialty: specialty._id,
      doctor: docUser._id,
      queueNumber: 1,
      status: 'IN_CONSULTATION',
      visitDate: new Date()
    });

    const rejectToday = await request(app)
      .post(`/api/v1/admin/visits/${todayVisit._id}/force-close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'تجربة إغلاق زيارة اليوم' });
    assert.equal(rejectToday.status, 409);

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const oldVisit = await Visit.create({
      patient: patient._id,
      specialty: specialty._id,
      doctor: docUser._id,
      queueNumber: 2,
      status: 'IN_CONSULTATION',
      visitDate: yesterday
    });

    const closeOld = await request(app)
      .post(`/api/v1/admin/visits/${oldVisit._id}/force-close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'انقطاع الطبيب عن العمل' });
    assert.equal(closeOld.status, 200);
    assert.equal(closeOld.body.data.status, 'CANCELLED');

    const log = await AuditLog.findOne({ action: 'VISIT_FORCE_CLOSED', entityId: String(oldVisit._id) });
    assert.ok(log);
  });
});
