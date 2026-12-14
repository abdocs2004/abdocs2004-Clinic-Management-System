import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-brand-suite-123456';

const mongoUri = process.env.MONGO_URI_TEST;
if (mongoUri) {
  const dbName = new URL(mongoUri).pathname.replace(/^\//, '').split('?')[0];
  if (!dbName.endsWith('_test')) throw new Error(`Refusing to run tests: database "${dbName}" must end with "_test"`);
}

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64');

describe('Clinic brand (logo + profile)', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  let admin; let doctorToken;
  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();
    await User.create({ name: 'Admin', email: 'admin@t.local', password: 'TestPassword123!', role: 'ADMIN' });
    await User.create({ name: 'Rec', email: 'rec@t.local', password: 'TestPassword123!', role: 'RECEPTIONIST' });
    const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'TestPassword123!' })).body.data.token;
    admin = await login('admin@t.local'); doctorToken = await login('rec@t.local');
  });
  after(async () => { await mongoose.connection.dropDatabase(); await mongoose.connection.close(); });

  it('الشعار الافتراضي والبيانات العامة متاحة بدون تسجيل دخول', async () => {
    const logo = await request(app).get('/api/v1/clinic/logo');
    assert.equal(logo.status, 200);
    assert.match(logo.headers['content-type'], /image/);
    const pub = await request(app).get('/api/v1/clinic/public');
    assert.equal(pub.status, 200);
    assert.match(pub.body.data.name, /تراست/);
  });

  it('الأدمن فقط يرفع شعارًا جديدًا، ويُرفض غير الصور', async () => {
    assert.equal((await request(app).post('/api/v1/admin/clinic/logo').set('Authorization', `Bearer ${doctorToken}`).attach('logo', PNG, 'l.png')).status, 403);
    assert.equal((await request(app).post('/api/v1/admin/clinic/logo').set('Authorization', `Bearer ${admin}`).attach('logo', Buffer.from('not an image'), 'x.png')).status, 400);
    assert.equal((await request(app).post('/api/v1/admin/clinic/logo').set('Authorization', `Bearer ${admin}`).attach('logo', PNG, 'l.png')).status, 200);
    const logo = await request(app).get('/api/v1/clinic/logo');
    assert.equal(logo.headers['content-type'], 'image/png');
    assert.equal(Buffer.compare(logo.body, PNG), 0);
  });

  it('تعديل الاسم والهاتف ينعكس على البيانات العامة، وإعادة الشعار الافتراضي', async () => {
    const r = await request(app).patch('/api/v1/admin/clinic/profile').set('Authorization', `Bearer ${admin}`).send({ name: 'اسم جديد', phone: '777123' });
    assert.equal(r.status, 200);
    const pub = await request(app).get('/api/v1/clinic/public');
    assert.equal(pub.body.data.name, 'اسم جديد');
    assert.equal(pub.body.data.phone, '777123');
    assert.equal((await request(app).delete('/api/v1/admin/clinic/logo').set('Authorization', `Bearer ${admin}`)).status, 200);
    assert.match((await request(app).get('/api/v1/clinic/logo')).headers['content-type'], /jpeg/);
  });
});
