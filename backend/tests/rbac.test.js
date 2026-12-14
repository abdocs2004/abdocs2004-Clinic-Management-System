import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-rbac-suite-123456';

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
const { default: Prescription } = await import('../models/Prescription.js');
const { default: RadiologyRequest } = await import('../models/RadiologyRequest.js');

describe('RBAC & Data Access Control', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  const tokens = {};
  let specA;
  let specB;
  let patientA;
  let patientB;
  let visitA;
  let visitB;
  let rxA;
  let radA;

  const loginAs = async (email) => {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'TestPassword123!' });
    assert.equal(res.status, 200);
    return res.body.data.token;
  };

  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();

    specA = await Specialty.create({ name: 'Internal Medicine', code: 'INT_TEST' });
    specB = await Specialty.create({ name: 'Dermatology', code: 'DERM_TEST' });

    const password = 'TestPassword123!';
    await User.create({ name: 'Admin', email: 'admin@test.local', password, role: 'ADMIN' });
    await User.create({ name: 'Reception', email: 'reception@test.local', password, role: 'RECEPTIONIST' });
    const docA = await User.create({ name: 'Dr A', email: 'doca@test.local', password, role: 'DOCTOR', specialty: specA._id });
    const docB = await User.create({ name: 'Dr B', email: 'docb@test.local', password, role: 'DOCTOR', specialty: specB._id });
    await User.create({ name: 'Pharmacy', email: 'pharmacy@test.local', password, role: 'PHARMACIST' });
    await User.create({ name: 'Radiology', email: 'radiology@test.local', password, role: 'RADIOLOGY' });
    await User.create({ name: 'Accountant', email: 'accountant@test.local', password, role: 'ACCOUNTANT' });
    await User.create({ name: 'Lab', email: 'lab@test.local', password, role: 'LAB' });

    tokens.ADMIN = await loginAs('admin@test.local');
    tokens.RECEPTIONIST = await loginAs('reception@test.local');
    tokens.DOCTOR_A = await loginAs('doca@test.local');
    tokens.DOCTOR_B = await loginAs('docb@test.local');
    tokens.PHARMACIST = await loginAs('pharmacy@test.local');
    tokens.RADIOLOGY = await loginAs('radiology@test.local');
    tokens.ACCOUNTANT = await loginAs('accountant@test.local');
    tokens.LAB = await loginAs('lab@test.local');

    patientA = await Patient.create({ serialNumber: 'CL-900001', fullName: 'Patient A', age: 30, phone: '01000000001' });
    patientB = await Patient.create({ serialNumber: 'CL-900002', fullName: 'Patient B', age: 40, phone: '01000000002' });

    visitA = await Visit.create({ patient: patientA._id, specialty: specA._id, doctor: docA._id, queueNumber: 1, status: 'PHARMACY_PENDING' });
    visitB = await Visit.create({ patient: patientB._id, specialty: specB._id, doctor: docB._id, queueNumber: 1, status: 'COMPLETED' });

    rxA = await Prescription.create({
      visit: visitA._id,
      patient: patientA._id,
      doctor: docA._id,
      diagnosis: 'Secret Diagnosis A',
      treatment: 'Secret Treatment A',
      items: [{ medication: 'Med A', dosage: '500mg', frequency: 'BID', duration: '5d' }]
    });

    radA = await RadiologyRequest.create({
      patient: patientA._id,
      visit: visitA._id,
      doctor: docA._id,
      specialty: specA._id,
      examType: 'X-Ray',
      bodyPart: 'Chest',
      reason: 'Checkup',
      status: 'COMPLETED',
      result: 'Normal'
    });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('1. Unauthenticated requests return 401 and role matrix enforces 2xx/403', async () => {
    const unauth = await request(app).get('/api/v1/patients');
    assert.equal(unauth.status, 401);

    assert.equal((await request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${tokens.ADMIN}`)).status, 200);
    assert.equal((await request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${tokens.RECEPTIONIST}`)).status, 403);
    assert.equal((await request(app).get('/api/v1/radiology').set('Authorization', `Bearer ${tokens.RADIOLOGY}`)).status, 200);
    assert.equal((await request(app).get('/api/v1/radiology').set('Authorization', `Bearer ${tokens.PHARMACIST}`)).status, 403);
  });

  it('2. Receptionist history & visit details omit medical content and radiology/patient returns 403', async () => {
    const histRes = await request(app).get(`/api/v1/patients/${patientA._id}/history`).set('Authorization', `Bearer ${tokens.RECEPTIONIST}`);
    assert.equal(histRes.status, 200);
    assert.equal(histRes.body.data.history[0].prescription, undefined);
    assert.equal(histRes.body.data.history[0].radiologyRequests, undefined);

    const radRes = await request(app).get(`/api/v1/radiology/patient/${patientA._id}`).set('Authorization', `Bearer ${tokens.RECEPTIONIST}`);
    assert.equal(radRes.status, 403);

    const visitRes = await request(app).get(`/api/v1/visits/${visitA._id}`).set('Authorization', `Bearer ${tokens.RECEPTIONIST}`);
    assert.equal(visitRes.status, 200);
    assert.equal(visitRes.body.data.history, undefined);
    assert.equal(visitRes.body.data.prescription, undefined);
  });

  it('3. Doctor B cannot read Doctor A prescription, radiology/visit, or untreated patient history (403), but can read own', async () => {
    assert.equal((await request(app).get(`/api/v1/prescriptions/${rxA._id}`).set('Authorization', `Bearer ${tokens.DOCTOR_B}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/radiology/visit/${visitA._id}`).set('Authorization', `Bearer ${tokens.DOCTOR_B}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/patients/${patientA._id}/history`).set('Authorization', `Bearer ${tokens.DOCTOR_B}`)).status, 403);

    assert.equal((await request(app).get(`/api/v1/prescriptions/${rxA._id}`).set('Authorization', `Bearer ${tokens.DOCTOR_A}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/radiology/visit/${visitA._id}`).set('Authorization', `Bearer ${tokens.DOCTOR_A}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/patients/${patientA._id}/history`).set('Authorization', `Bearer ${tokens.DOCTOR_A}`)).status, 200);
  });

  it('4. GET /prescriptions for Doctor returns only their own prescriptions', async () => {
    const resB = await request(app).get('/api/v1/prescriptions').set('Authorization', `Bearer ${tokens.DOCTOR_B}`);
    assert.equal(resB.status, 200);
    assert.equal(resB.body.data.length, 0);

    const resA = await request(app).get('/api/v1/prescriptions').set('Authorization', `Bearer ${tokens.DOCTOR_A}`);
    assert.equal(resA.status, 200);
    assert.equal(resA.body.data.length, 1);
  });

  it('5. Pharmacist cannot access patient history (403), visits/:id omits history, and dispense works', async () => {
    assert.equal((await request(app).get(`/api/v1/patients/${patientA._id}/history`).set('Authorization', `Bearer ${tokens.PHARMACIST}`)).status, 403);

    const visitRes = await request(app).get(`/api/v1/visits/${visitA._id}`).set('Authorization', `Bearer ${tokens.PHARMACIST}`);
    assert.equal(visitRes.status, 200);
    assert.equal(visitRes.body.data.history, undefined);
    assert.ok(visitRes.body.data.prescription);

    const dispRes = await request(app).patch(`/api/v1/prescriptions/${rxA._id}/dispense`).set('Authorization', `Bearer ${tokens.PHARMACIST}`).send({});
    assert.equal(dispRes.status, 200);
    assert.equal(dispRes.body.data.status, 'COMPLETED');
  });

  it('6. Responses include both id and _id', async () => {
    const res = await request(app).get(`/api/v1/visits/${visitA._id}`).set('Authorization', `Bearer ${tokens.DOCTOR_A}`);
    assert.equal(res.status, 200);
    assert.ok(res.body.data.visit._id);
    assert.ok(res.body.data.visit.id);
    assert.equal(String(res.body.data.visit.id), String(res.body.data.visit._id));
  });

  it('7. ACCOUNTANT and LAB can access auth/me but receive 403 on data endpoints', async () => {
    for (const role of ['ACCOUNTANT', 'LAB']) {
      const meRes = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tokens[role]}`);
      assert.equal(meRes.status, 200);
      assert.ok(Array.isArray(meRes.body.data.permissions));

      assert.equal((await request(app).get('/api/v1/patients').set('Authorization', `Bearer ${tokens[role]}`)).status, 403);
      assert.equal((await request(app).get('/api/v1/visits/queue').set('Authorization', `Bearer ${tokens[role]}`)).status, 403);
      assert.equal((await request(app).get('/api/v1/prescriptions').set('Authorization', `Bearer ${tokens[role]}`)).status, 403);
      assert.equal((await request(app).get('/api/v1/radiology').set('Authorization', `Bearer ${tokens[role]}`)).status, 403);
      assert.equal((await request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${tokens[role]}`)).status, 403);
    }
  });
});
