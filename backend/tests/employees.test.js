import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-employees-suite-123456';

const mongoUri = process.env.MONGO_URI_TEST;
if (mongoUri) {
  const dbName = new URL(mongoUri).pathname.replace(/^\//, '').split('?')[0];
  if (!dbName.endsWith('_test')) throw new Error(`Refusing to run tests: database "${dbName}" must end with "_test"`);
}

const { getOrCreateDailyDrawer } = await import('../services/shiftService.js');
const { employeesReport } = await import('../services/employeeReportService.js');
const { default: User } = await import('../models/User.js');
const { default: CashShift } = await import('../models/CashShift.js');

describe('Employee daily drawer (no manual shifts)', { skip: !mongoUri ? 'MONGO_URI_TEST is not set' : false }, () => {
  let a; let b;
  before(async () => {
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();
    a = await User.create({ name: 'موظف أ', email: 'a@t.local', password: 'TestPassword123!', role: 'RECEPTIONIST' });
    b = await User.create({ name: 'موظف ب', email: 'b@t.local', password: 'TestPassword123!', role: 'RECEPTIONIST' });
  });
  after(async () => { await mongoose.connection.dropDatabase(); await mongoose.connection.close(); });

  it('ينشئ درجًا واحدًا لكل موظف ويعيد نفسه (حتى مع الطلبات المتزامنة)', async () => {
    const [d1, d2, d3] = await Promise.all([getOrCreateDailyDrawer(a), getOrCreateDailyDrawer(a), getOrCreateDailyDrawer(b)]);
    assert.equal(String(d1._id), String(d2._id));
    assert.notEqual(String(d1._id), String(d3._id));
    assert.equal(await CashShift.countDocuments({ status: 'OPEN' }), 2);
    assert.equal(d1.employeeName, 'موظف أ');
  });

  it('درج يوم سابق يُقفل تلقائيًا ويُنشأ درج جديد لليوم', async () => {
    const old = await CashShift.findOne({ cashier: a._id });
    await CashShift.updateOne({ _id: old._id }, { openedAt: new Date(Date.now() - 3 * 86400000) });
    const fresh = await getOrCreateDailyDrawer(a);
    assert.notEqual(String(fresh._id), String(old._id));
    const closed = await CashShift.findById(old._id);
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.variance, 0);
  });

  it('تقرير الموظفين يعرض كل موظفي الاستقبال حتى بدون عمليات', async () => {
    const r = await employeesReport({});
    assert.equal(r.employees.length, 2);
    assert.equal(r.totals.net, 0);
  });
});
