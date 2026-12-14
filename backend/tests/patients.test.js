import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DEFAULT_COUNTRY_CODE = '20';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-patients-suite-123456';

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

describe('Phase 2-A Patient Registry', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  let receptionToken;
  let doctorToken;
  let pharmacistToken;
  let doctorUser;
  let specialty;
  let firstPatientId;

  const loginAs = async (email) => {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'TestPassword123!' });
    assert.equal(res.status, 200);
    return res.body.data.token;
  };

  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();

    specialty = await Specialty.create({ name: 'Internal Medicine', code: 'INT_P2A' });
    const password = 'TestPassword123!';
    await User.create({ name: 'Reception', email: 'rec@p2a.local', password, role: 'RECEPTIONIST' });
    doctorUser = await User.create({ name: 'Dr P2A', email: 'doc@p2a.local', password, role: 'DOCTOR', specialty: specialty._id });
    await User.create({ name: 'Pharmacist', email: 'pharm@p2a.local', password, role: 'PHARMACIST' });

    receptionToken = await loginAs('rec@p2a.local');
    doctorToken = await loginAs('doc@p2a.local');
    pharmacistToken = await loginAs('pharm@p2a.local');
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('1. Duplicate phone detection works across formats and succeeds with confirmDuplicate', async () => {
    const res1 = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionToken}`)
      .send({
        fullName: 'أحمد محمد',
        phone: '01012345678',
        dateOfBirth: '1990-01-01',
        emergencyContact: { name: 'علي', phone: '01099999999', relationship: 'أخ' },
        messagingConsent: { granted: true, channel: 'WHATSAPP' }
      });
    assert.equal(res1.status, 201);
    firstPatientId = res1.body.data.id;
    assert.equal(res1.body.data.phoneNormalized, '+201012345678');

    const dupRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionToken}`)
      .send({ fullName: 'احمد محمد', phone: '+20 10 1234 5678', age: 35 });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.code, 'DUPLICATE_PHONE');
    assert.equal(dupRes.body.details.length, 1);
    assert.equal(dupRes.body.details[0].sameName, true);

    const confirmRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionToken}`)
      .send({ fullName: 'احمد محمد', phone: '00201012345678', age: 35, confirmDuplicate: true });
    assert.equal(confirmRes.status, 201);
  });

  it('2. Inactive patient appears in duplicate matches and active=all filter works', async () => {
    await request(app).delete(`/api/v1/patients/${firstPatientId}`).set('Authorization', `Bearer ${receptionToken}`);

    const dupRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionToken}`)
      .send({ fullName: 'مريض جديد', phone: '٠١٠١٢٣٤٥٦٧٨', age: 25 });
    assert.equal(dupRes.status, 409);
    assert.ok(dupRes.body.details.some((d) => d.active === false));

    const allRes = await request(app).get('/api/v1/patients?active=all').set('Authorization', `Bearer ${receptionToken}`);
    assert.equal(allRes.status, 200);
    assert.ok(allRes.body.data.some((p) => p.active === false));

    await request(app).post(`/api/v1/patients/${firstPatientId}/reactivate`).set('Authorization', `Bearer ${receptionToken}`);
  });

  it('3. Search by last digits finds patient and consent change audits without phone', async () => {
    const searchRes = await request(app).get('/api/v1/patients?q=345678').set('Authorization', `Bearer ${receptionToken}`);
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.body.data.length >= 1);

    const withdrawRes = await request(app)
      .patch(`/api/v1/patients/${firstPatientId}`)
      .set('Authorization', `Bearer ${receptionToken}`)
      .send({ messagingConsent: { granted: false, channel: 'NONE' } });
    assert.equal(withdrawRes.status, 200);
    assert.ok(withdrawRes.body.data.messagingConsent.withdrawnAt);

    const log = await AuditLog.findOne({ action: 'PATIENT_CONSENT_CHANGED', entityId: String(firstPatientId) }).sort({ createdAt: -1 });
    assert.ok(log);
    assert.equal(log.metadata.newGranted, false);
    assert.equal(log.metadata.phone, undefined);
  });

  it('4. Field visibility by role and computed age from dateOfBirth', async () => {
    await Visit.create({ patient: firstPatientId, specialty: specialty._id, doctor: doctorUser._id, queueNumber: 1 });

    const docRes = await request(app).get(`/api/v1/patients/${firstPatientId}`).set('Authorization', `Bearer ${doctorToken}`);
    assert.equal(docRes.status, 200);
    assert.equal(docRes.body.data.messagingConsent, undefined);
    assert.ok(docRes.body.data.emergencyContact);
    assert.ok(docRes.body.data.age >= 35);

    const pharmRes = await request(app).get(`/api/v1/patients/${firstPatientId}`).set('Authorization', `Bearer ${pharmacistToken}`);
    assert.equal(pharmRes.status, 200);
    assert.equal(pharmRes.body.data.messagingConsent, undefined);
    assert.equal(pharmRes.body.data.emergencyContact, undefined);
  });
});
