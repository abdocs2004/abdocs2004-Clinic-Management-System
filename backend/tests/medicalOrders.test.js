import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-medical-orders-123456';

const mongoUri = process.env.MONGO_URI_TEST;
if (mongoUri) {
  const dbName = new URL(mongoUri).pathname.replace(/^\//, '').split('?')[0];
  if (!dbName.endsWith('_test')) throw new Error(`Refusing to run tests: database "${dbName}" must end with "_test"`);
}

const { default: app } = await import('../app.js');
const { saveDraftSchema, cancelItemSchema } = await import('../validators/medicalOrderValidators.js');
const { default: User } = await import('../models/User.js');
const { default: Specialty } = await import('../models/Specialty.js');
const { default: Patient } = await import('../models/Patient.js');
const { default: Visit } = await import('../models/Visit.js');
const { default: CashShift } = await import('../models/CashShift.js');
const { default: Service } = await import('../models/Service.js');
const { default: LabRequest } = await import('../models/LabRequest.js');
const { default: RadiologyRequest } = await import('../models/RadiologyRequest.js');
const { default: Invoice } = await import('../models/Invoice.js');

describe('Medical orders validators (no DB)', () => {
  it('الواجهة لا ترسل أسعارًا: الحقول الزائدة تُهمل', () => {
    const out = saveDraftSchema.parse({ items: [{ serviceId: 'a'.repeat(24), price: 1 }] });
    assert.equal('price' in out.items[0], false);
  });
  it('الإلغاء يتطلب سببًا', () => {
    assert.throws(() => cancelItemSchema.parse({ reason: '' }));
  });
});

describe('Medical orders end-to-end', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  const T = {};
  let doctor; let patient; let visit; let labSvc; let labSvc2; let radSvc; let inactiveSvc;
  const auth = (t) => ({ Authorization: `Bearer ${T[t]}` });
  const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'TestPassword123!' })).body.data.token;
  const draft = (items, token = 'DOCTOR') => request(app).put(`/api/v1/medical-orders/visit/${visit._id}/draft`).set(auth(token)).send({ items });
  const confirmVisit = () => request(app).patch(`/api/v1/visits/${visit._id}/consultation`).set(auth('DOCTOR'))
    .send({ diagnosis: 'dx', items: [{ medication: 'Med', dosage: '1', frequency: 'BID', duration: '3d' }] });
  const pending = async () => (await request(app).get('/api/v1/medical-orders/pending-payment').set(auth('RECEPTIONIST'))).body.data;
  const pay = (invoiceId, amount, token = 'RECEPTIONIST') => request(app).post(`/api/v1/invoices/${invoiceId}/payments`).set(auth(token)).send({ amount, method: 'CASH' });

  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();
    const spec = await Specialty.create({ name: 'Internal', code: 'INT_T' });
    const password = 'TestPassword123!';
    const mk = (name, role, extra = {}) => User.create({ name, email: `${role.toLowerCase()}@t.local`, password, role, ...extra });
    await mk('Admin', 'ADMIN');
    const rec = await mk('Rec', 'RECEPTIONIST');
    doctor = await mk('Dr', 'DOCTOR', { specialty: spec._id });
    await mk('Lab', 'LAB'); await mk('Rad', 'RADIOLOGY'); await mk('Acc', 'ACCOUNTANT');
    for (const r of ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'LAB', 'RADIOLOGY', 'ACCOUNTANT']) T[r] = await login(`${r.toLowerCase()}@t.local`);
    await CashShift.create({ cashier: rec._id, status: 'OPEN', openingFloat: 0 });

    patient = await Patient.create({ serialNumber: 'CL-800001', fullName: 'P', age: 30, phone: '01000000009' });
    visit = await Visit.create({ patient: patient._id, specialty: spec._id, doctor: doctor._id, queueNumber: 1, status: 'IN_CONSULTATION' });

    const cats = (await request(app).get('/api/v1/medical-catalog/categories').set(auth('ADMIN'))).body.data;
    const labCat = cats.find((c) => c.department === 'LAB');
    const radCat = cats.find((c) => c.department === 'RADIOLOGY');
    const mkSvc = async (department, categoryId, nameAr, price, extra = {}) =>
      (await request(app).post('/api/v1/medical-catalog/services').set(auth('ADMIN')).send({ department, categoryId, nameAr, price, ...extra })).body.data;
    labSvc = await mkSvc('LAB', labCat._id, 'صورة دم', 80);
    labSvc2 = await mkSvc('LAB', labCat._id, 'سكر صائم', 40);
    radSvc = await mkSvc('RADIOLOGY', radCat._id, 'أشعة صدر', 150, { attributes: { bodyPart: 'الصدر', views: 2 } });
    inactiveSvc = await mkSvc('LAB', labCat._id, 'موقوف', 10, { active: false });
  });

  after(async () => { await mongoose.connection.dropDatabase(); await mongoose.connection.close(); });

  it('الكتالوج: أدمن فقط يكتب، وأكواد LAB001/RAD001 تلقائية', async () => {
    assert.match(labSvc.code, /^LAB\d{3}$/);
    assert.match(radSvc.code, /^RAD\d{3}$/);
    const r = await request(app).post('/api/v1/medical-catalog/services').set(auth('DOCTOR')).send({});
    assert.equal(r.status, 403);
  });

  it('الطبيب لا يستطيع طلب خدمة موقوفة ولا إرسال أسعار', async () => {
    assert.equal((await draft([{ serviceId: String(inactiveSvc._id) }])).status >= 400, true);
    const res = await draft([{ serviceId: String(labSvc._id), price: 0.01 }]);
    assert.equal(res.status, 200);
  });

  it('منع تكرار نفس الخدمة في المسودة', async () => {
    const id = String(labSvc._id);
    const res = await draft([{ serviceId: id }, { serviceId: id }, { serviceId: String(labSvc2._id) }, { serviceId: String(radSvc._id), options: { contrast: 'NONE' } }]);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.items.length, 3);
  });

  it('غير الطبيب لا يكتب مسودة', async () => {
    assert.equal((await draft([{ serviceId: String(labSvc._id) }], 'RECEPTIONIST')).status, 403);
  });

  it('لا تظهر عند الاستقبال قبل تأكيد الكشف، وتظهر مرة واحدة بعده حتى مع تكرار التأكيد', async () => {
    assert.equal((await pending()).length, 0);
    assert.equal((await confirmVisit()).status, 200);
    await confirmVisit();
    const list = await pending();
    assert.equal(list.length, 1);
    assert.equal(list[0].items.length, 3);
    assert.equal(list[0].total, 270);
    assert.equal(await LabRequest.countDocuments({ visit: visit._id }), 2);
    assert.equal(await RadiologyRequest.countDocuments({ visit: visit._id }), 1);
  });

  it('غير مدفوع: لا يظهر للمعمل/الأشعة ولا بالطلب المباشر', async () => {
    for (const [role, base] of [['LAB', 'lab'], ['RADIOLOGY', 'radiology']]) {
      const res = await request(app).get(`/api/v1/${base}`).set(auth(role));
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 0);
      assert.equal((await request(app).get(`/api/v1/${base}?status=PENDING_PAYMENT`).set(auth(role))).status, 403);
    }
    const lab = await LabRequest.findOne({ visit: visit._id });
    assert.equal((await request(app).patch(`/api/v1/lab/${lab._id}/start`).set(auth('LAB'))).status >= 400, true);
  });

  let invoiceId;
  it('إصدار فاتورة واحدة مختلطة (معمل + أشعة) بلا تكرار، بسعر الكتالوج', async () => {
    const [order] = await pending();
    const [a, b] = await Promise.all([1, 2].map(() => request(app).post(`/api/v1/medical-orders/${order._id}/invoice`).set(auth('RECEPTIONIST'))));
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal(String(a.body.data._id), String(b.body.data._id));
    assert.equal(await Invoice.countDocuments({ visit: visit._id, 'lines.source.type': 'MEDICAL_ORDER_ITEM' }), 1);
    invoiceId = a.body.data._id;
    assert.equal(a.body.data.total, 270);
    assert.equal((await request(app).post(`/api/v1/medical-orders/${order._id}/invoice`).set(auth('DOCTOR'))).status, 403);
  });

  it('تغيير سعر الكتالوج بعد الإصدار لا يغيّر الفاتورة (لقطة السعر)', async () => {
    await request(app).patch(`/api/v1/medical-catalog/services/${labSvc._id}`).set(auth('ADMIN')).send({ price: 999 });
    const inv = await Invoice.findById(invoiceId).lean();
    assert.equal(inv.total, 270);
    const line = inv.lines.find((l) => l.serviceCode === labSvc.code);
    assert.equal(line.unitPrice, 80);
  });

  it('الدفع الجزئي لا يُفعّل التنفيذ، والدفع الكامل يفعّله، والدفع المزدوج مرفوض', async () => {
    assert.equal((await pay(invoiceId, 100)).status < 300, true);
    assert.equal(await LabRequest.countDocuments({ visit: visit._id, status: 'PAID' }), 0);
    const results = await Promise.all([pay(invoiceId, 170), pay(invoiceId, 170)]);
    assert.equal(results.filter((r) => r.status < 300).length, 1);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await LabRequest.countDocuments({ visit: visit._id, status: 'PAID' }), 2);
    assert.equal(await RadiologyRequest.countDocuments({ visit: visit._id, status: 'PAID' }), 1);
    assert.equal((await Invoice.findById(invoiceId)).balance, 0);
  });

  it('بعد الدفع: يظهر للقسم المختص فقط ويمكن بدء التنفيذ', async () => {
    const lab = await request(app).get('/api/v1/lab').set(auth('LAB'));
    assert.equal(lab.body.data.length, 2);
    const rad = await request(app).get('/api/v1/radiology').set(auth('RADIOLOGY'));
    assert.equal(rad.body.data.length, 1);
    assert.equal(rad.body.data[0].serviceCode, radSvc.code);
    const start = await request(app).patch(`/api/v1/lab/${lab.body.data[0]._id}/start`).set(auth('LAB'));
    assert.equal(start.status, 200);
    assert.equal((await request(app).patch(`/api/v1/radiology/${rad.body.data[0]._id}/start`).set(auth('LAB'))).status, 403);
  });

  it('إلغاء خدمة مدفوعة بدون استرداد مالي معتمد مرفوض (ولا حذف)', async () => {
    const rad = await RadiologyRequest.findOne({ visit: visit._id });
    const res = await request(app).post(`/api/v1/medical-orders/items/RADIOLOGY/${rad._id}/cancel`).set(auth('ADMIN')).send({ reason: 'سبب الإلغاء' });
    assert.equal(res.status >= 400, true);
    assert.equal((await RadiologyRequest.findById(rad._id)).status, 'PAID');
    assert.equal((await request(app).post(`/api/v1/medical-orders/items/RADIOLOGY/${rad._id}/cancel`).set(auth('RECEPTIONIST')).send({ reason: 'سبب' })).status, 403);
  });

  it('خدمة لها تاريخ لا تُحذف (لا يوجد DELETE) وتُعطَّل فقط', async () => {
    assert.equal((await request(app).delete(`/api/v1/medical-catalog/services/${labSvc._id}`).set(auth('ADMIN'))).status, 404);
    const off = await request(app).patch(`/api/v1/medical-catalog/services/${labSvc._id}`).set(auth('ADMIN')).send({ active: false });
    assert.equal(off.status, 200);
    assert.equal(await Service.countDocuments({ _id: labSvc._id }), 1);
  });

  it('استيراد CSV: يحدّث بالكود ويُبلغ عن الأخطاء بالسطر', async () => {
    const res = await request(app).post('/api/v1/medical-catalog/services/import').set(auth('ADMIN')).send({
      department: 'LAB', rows: [{ nameAr: 'وظائف كبد', category: 'LFT', price: '120' }, { nameAr: '', category: 'X', price: '1' }]
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.errors.length, 1);
    assert.equal(res.body.data.errors[0].line, 3);
  });

  describe('مريض خارجي (تحاليل/أشعة بدون كشف)', () => {
    const walkIn = (body, token = 'RECEPTIONIST') => request(app).post('/api/v1/visits/walk-in').set(auth(token)).send(body);
    let firstVisitId;

    it('مبلغ الدفع يجب أن يساوي سعر الكتالوج، وإلا لا يُنشأ شيء', async () => {
      const before = await Visit.countDocuments({ visitType: 'LAB' });
      const bad = await walkIn({ patientId: String(patient._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 1 }] });
      assert.equal(bad.status, 400);
      assert.equal(await Visit.countDocuments({ visitType: 'LAB' }), before);
    });

    it('خدمة موقوفة أو من قسم آخر مرفوضة، والدكتور لا يسجل', async () => {
      assert.equal((await walkIn({ patientId: String(patient._id), department: 'LAB', items: [{ serviceId: String(inactiveSvc._id) }], payments: [{ method: 'CASH', amount: 10 }] })).status >= 400, true);
      assert.equal((await walkIn({ patientId: String(patient._id), department: 'LAB', items: [{ serviceId: String(radSvc._id) }], payments: [{ method: 'CASH', amount: 150 }] })).status, 400);
      assert.equal((await walkIn({ patientId: String(patient._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 40 }] }, 'DOCTOR')).status, 403);
    });

    it('تسجيل صحيح: دور LAB-001 وفاتورة مدفوعة وطلب PAID بلا طبيب ويظهر للمعمل فقط', async () => {
      const res = await walkIn({ patientId: String(patient._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 40 }] });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.visit.queueCode, 'LAB-001');
      assert.equal(res.body.data.invoice.status, 'PAID');
      firstVisitId = res.body.data.visit._id;
      const lab = await LabRequest.findOne({ visit: firstVisitId });
      assert.equal(lab.status, 'PAID');
      assert.equal(lab.doctor, undefined);
      const list = await request(app).get('/api/v1/lab').set(auth('LAB'));
      assert.equal(list.body.data.some((r) => String(r._id) === String(lab._id)), true);
      const rad = await request(app).get('/api/v1/radiology').set(auth('RADIOLOGY'));
      assert.equal(rad.body.data.some((r) => String(r.visit?._id || r.visit) === String(firstVisitId)), false);
      assert.equal((await pending()).some((o) => String(o.visit?._id || o.visit) === String(firstVisitId)), false);
    });

    it('دور مستقل لكل قسم، ولا يتعارض مع كشف نفس اليوم', async () => {
      const res = await walkIn({ patientId: String(patient._id), department: 'RADIOLOGY', items: [{ serviceId: String(radSvc._id), options: { contrast: 'NONE' } }], payments: [{ method: 'CASH', amount: 60 }, { method: 'WALLET', walletProvider: 'JAWALI', amount: 90, reference: 'ref1' }] });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.data.visit.queueCode, 'RAD-001');
    });

    it('النتيجة المكتوبة تُحوَّل لمستند PDF عند الاستقبال وتُقفل الزيارة', async () => {
      const lab = await LabRequest.findOne({ visit: firstVisitId });
      assert.equal((await request(app).patch(`/api/v1/lab/${lab._id}/start`).set(auth('LAB'))).status, 200);
      const done = await request(app).patch(`/api/v1/lab/${lab._id}/complete`).set(auth('LAB')).field('result', 'Glucose 90 mg/dL');
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.equal((await Visit.findById(firstVisitId)).status, 'COMPLETED');
      const docs = await request(app).get('/api/v1/documents').set(auth('RECEPTIONIST'));
      assert.equal(docs.status, 200);
      assert.equal(JSON.stringify(docs.body.data).includes(String(lab._id)), true);
    });
  });

  it('ملف العرض (أسنان) يُحفظ فعليًا عند إنشاء التخصص وتعديله', async () => {
    const created = await request(app).post('/api/v1/specialties').set(auth('ADMIN')).send({ name: 'أسنان اختبار', code: 'DNT_T', uiProfile: 'DENTAL' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.uiProfile, 'DENTAL');
    const gen = await request(app).post('/api/v1/specialties').set(auth('ADMIN')).send({ name: 'عام اختبار', code: 'GEN_T' });
    assert.equal(gen.body.data.uiProfile, 'GENERAL');
    const upd = await request(app).put(`/api/v1/specialties/${gen.body.data.id}`).set(auth('ADMIN')).send({ uiProfile: 'DENTAL' });
    assert.equal(upd.status, 200);
    assert.equal((await request(app).get(`/api/v1/specialties/${gen.body.data.id}`).set(auth('ADMIN'))).body.data.uiProfile, 'DENTAL');
  });

  describe('الخصومات والحذف الآمن', () => {
    let p2;
    const walkIn = (body, token = 'RECEPTIONIST') => request(app).post('/api/v1/visits/walk-in').set(auth(token)).send(body);
    before(async () => { p2 = await Patient.create({ serialNumber: 'CL-800002', fullName: 'خصم', age: 40, phone: '01000000010' }); });

    it('المدير فقط يحدد خصم المريض؛ الاستقبال ممنوع', async () => {
      const denied = await request(app).patch(`/api/v1/patients/${p2._id}/discount`).set(auth('RECEPTIONIST')).send({ discountPercent: 10 });
      assert.equal(denied.status, 403);
      const bad = await request(app).patch(`/api/v1/patients/${p2._id}/discount`).set(auth('ADMIN')).send({ discountPercent: 150 });
      assert.equal(bad.status, 400);
      const ok = await request(app).patch(`/api/v1/patients/${p2._id}/discount`).set(auth('ADMIN')).send({ discountPercent: 10, discountNote: 'عميل مميز' });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.discountPercent, 10);
    });

    it('الخصم يسري على التحاليل والأشعة: السعر 40 يصبح 36 والدفع الأقل أو الأعلى مرفوض', async () => {
      const wrong = await walkIn({ patientId: String(p2._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 40 }] });
      assert.equal(wrong.status, 400);
      const ok = await walkIn({ patientId: String(p2._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 36 }] });
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
      const inv = await Invoice.findById(ok.body.data.invoice._id || ok.body.data.invoice.id);
      assert.equal(inv.total, 36);
      assert.equal(inv.patientDiscount.percent, 10);
      assert.equal(inv.status, 'PAID');
    });

    it('قريب موظف: لا يعمل قبل أن يحدد المدير نسبة الموظف، ثم يطبَّق الأعلى فقط', async () => {
      const p3 = await Patient.create({ serialNumber: 'CL-800003', fullName: 'قريب', age: 20, phone: '01000000011' });
      const no = await request(app).post(`/api/v1/patients/${p3._id}/staff-relative`).set(auth('RECEPTIONIST')).send({ relationship: 'أخ' });
      assert.equal(no.status, 409);
      const rec = await User.findOne({ role: 'RECEPTIONIST' });
      const set = await request(app).patch(`/api/v1/admin/users/${rec._id}`).set(auth('ADMIN')).send({ referralDiscountPercent: 25 });
      assert.equal(set.status, 200);
      const yes = await request(app).post(`/api/v1/patients/${p3._id}/staff-relative`).set(auth('RECEPTIONIST')).send({ relationship: 'أخ' });
      assert.equal(yes.status, 200);
      await request(app).patch(`/api/v1/patients/${p3._id}/discount`).set(auth('ADMIN')).send({ discountPercent: 10 });
      const res = await walkIn({ patientId: String(p3._id), department: 'LAB', items: [{ serviceId: String(labSvc2._id) }], payments: [{ method: 'CASH', amount: 30 }] });
      assert.equal(res.status, 201, JSON.stringify(res.body)); // 40 - 25% (الأعلى) وليس 35% متراكمة
      const again = await request(app).post(`/api/v1/patients/${p3._id}/staff-relative`).set(auth('RECEPTIONIST')).send({});
      assert.equal(again.status, 409);
    });

    it('الإدارة تضيف مريضًا بخصم ويظهر للاستقبال', async () => {
      const res = await request(app).post('/api/v1/patients').set(auth('ADMIN')).send({ fullName: 'مريض الإدارة', phone: '01000000012', age: 33, discountPercent: 15 });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const list = await request(app).get('/api/v1/patients?q=مريض الإدارة').set(auth('RECEPTIONIST'));
      assert.equal(list.body.data[0].discount.percent, 15);
      const byRec = await request(app).post('/api/v1/patients').set(auth('RECEPTIONIST')).send({ fullName: 'استقبال', phone: '01000000013', age: 30, discountPercent: 50 });
      assert.equal(byRec.status, 201);
      assert.equal((await Patient.findById(byRec.body.data.id)).discountPercent, 0);
    });

    it('تصدير Excel للمدير فقط', async () => {
      assert.equal((await request(app).get('/api/v1/patients/export.xlsx').set(auth('RECEPTIONIST'))).status, 403);
      const ok = await request(app).get('/api/v1/patients/export.xlsx').set(auth('ADMIN')).buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
      assert.equal(ok.status, 200);
      assert.match(ok.headers['content-type'], /spreadsheetml/);
      assert.equal(ok.body.slice(0, 2).toString(), 'PK');
    });

    it('الحذف الآمن: غرفة غير مستخدمة تُحذف، وتخصص/خدمة/مريض له سجلات يُرفض', async () => {
      const room = (await request(app).post('/api/v1/rooms').set(auth('ADMIN')).send({ name: 'غرفة مؤقتة' })).body.data;
      assert.equal((await request(app).delete(`/api/v1/rooms/${room._id}`).set(auth('ADMIN'))).status, 200);
      const spec = await Specialty.findOne({ code: 'INT_T' });
      const blockedSpec = await request(app).delete(`/api/v1/specialties/${spec._id}`).set(auth('ADMIN'));
      assert.equal(blockedSpec.status, 409);
      assert.equal(blockedSpec.body.code, 'IN_USE');
      const blockedSvc = await request(app).delete(`/api/v1/medical-catalog/services/${labSvc2._id}`).set(auth('ADMIN'));
      assert.equal(blockedSvc.status, 409);
      assert.equal((await request(app).delete(`/api/v1/patients/${p2._id}/permanent`).set(auth('ADMIN'))).status, 409);
      assert.equal((await request(app).delete(`/api/v1/specialties/${spec._id}`).set(auth('RECEPTIONIST'))).status, 403);
      const unused = (await request(app).post('/api/v1/medical-catalog/services').set(auth('ADMIN')).send({ department: 'LAB', categoryId: labSvc.medicalCategory, nameAr: 'للحذف', price: 5 })).body.data;
      assert.equal((await request(app).delete(`/api/v1/medical-catalog/services/${unused._id}`).set(auth('ADMIN'))).status, 200);
    });

    it('لا يحذف المدير حسابه ولا آخر إدارة', async () => {
      const admin = await User.findOne({ role: 'ADMIN' });
      assert.equal((await request(app).delete(`/api/v1/admin/users/${admin._id}`).set(auth('ADMIN'))).status, 400);
    });
  });
});
