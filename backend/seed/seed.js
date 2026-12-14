// Full local-development seed: specialties, the 5 demo doctors, and one
// account per remaining role. Safe to re-run - every record is upserted by
// its natural unique key (email / specialty code), so running this twice
// never creates duplicates.
import 'dotenv/config';
import { connectDatabase } from '../config/database.js';
import Specialty from '../models/Specialty.js';
import User from '../models/User.js';

const SPECIALTIES = [
  { name: 'Internal Medicine', code: 'INTERNAL_MED' },
  { name: 'Ophthalmology', code: 'OPHTHALMOLOGY' },
  { name: 'Dermatology', code: 'DERMATOLOGY' },
  { name: 'Orthopedics', code: 'ORTHOPEDICS' },
  { name: 'Gastroenterology / Hepatology', code: 'GASTRO_HEPATOLOGY' }
];

const DOCTORS = [
  { name: 'Dr. Ahmed Hassan', email: 'ahmed.hassan@clinic.local', specialtyCode: 'INTERNAL_MED' },
  { name: 'Dr. Mohamed Ali', email: 'mohamed.ali@clinic.local', specialtyCode: 'OPHTHALMOLOGY' },
  { name: 'Dr. Omar Mahmoud', email: 'omar.mahmoud@clinic.local', specialtyCode: 'DERMATOLOGY' },
  { name: 'Dr. Youssef Ibrahim', email: 'youssef.ibrahim@clinic.local', specialtyCode: 'ORTHOPEDICS' },
  { name: 'Dr. Mostafa Khaled', email: 'mostafa.khaled@clinic.local', specialtyCode: 'GASTRO_HEPATOLOGY' }
];

const DEMO_PASSWORD = process.env.SEED_PASSWORD || 'ChangeMe123!';

async function upsertUser({ name, email, role, specialty }) {
  let user = await User.findOne({ email });
  if (user) {
    user.name = name; user.role = role; user.active = true;
    user.password = DEMO_PASSWORD;
    if (specialty) user.specialty = specialty;
    await user.save();
  } else {
    user = await User.create({ name, email, password: DEMO_PASSWORD, role, specialty });
  }
  return user;
}

async function run() {
  await connectDatabase();

  const specialtyByCode = new Map();
  for (const item of SPECIALTIES) {
    const specialty = await Specialty.findOneAndUpdate(
      { code: item.code },
      { name: item.name, code: item.code, active: true },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    specialtyByCode.set(item.code, specialty);
    console.log(`Specialty ready: ${specialty.name}`);
  }

  for (const doctor of DOCTORS) {
    const specialty = specialtyByCode.get(doctor.specialtyCode);
    const user = await upsertUser({ name: doctor.name, email: doctor.email, role: 'DOCTOR', specialty: specialty._id });
    console.log(`Doctor ready: ${user.name} <${user.email}> — ${specialty.name}`);
  }

  const staff = [
    { name: 'Medical Center Admin', email: 'admin@clinic.local', role: 'ADMIN' },
    { name: 'Front Desk', email: 'reception@clinic.local', role: 'RECEPTIONIST' },
    { name: 'Pharmacy', email: 'pharmacy@clinic.local', role: 'PHARMACIST' },
    { name: 'Radiology Center', email: 'radiology@clinic.local', role: 'RADIOLOGY' },
    { name: 'Accounting', email: 'accounting@clinic.local', role: 'ACCOUNTANT' },
    { name: 'Laboratory', email: 'lab@clinic.local', role: 'LAB' }
  ];
  for (const account of staff) {
    const user = await upsertUser(account);
    console.log(`${account.role} ready: ${user.name} <${user.email}>`);
  }

  console.log(`\nAll demo accounts use the password: ${DEMO_PASSWORD}`);
  console.log('(Set SEED_PASSWORD in your environment before seeding to use a different one.)');
  process.exit(0);
}

run().catch((error) => { console.error('Seeding failed:', error); process.exit(1); });
