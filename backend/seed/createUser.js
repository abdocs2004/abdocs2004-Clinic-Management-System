// Create or update a single account, e.g. for adding one more staff login
// without re-running the full demo seed.
//
//   node seed/createUser.js "Dr. Sara" sara@clinic.local ChangeMe123! DOCTOR DERMATOLOGY
//   node seed/createUser.js "Front Desk 2" desk2@clinic.local ChangeMe123! RECEPTIONIST
import 'dotenv/config';
import { connectDatabase } from '../config/database.js';
import User, { USER_ROLES } from '../models/User.js';
import Specialty from '../models/Specialty.js';

const [,, name = 'Clinic Administrator', email = 'admin@clinic.local', password = 'ChangeMe123!', role = 'ADMIN', specialtyCode] = process.argv;

if (!USER_ROLES.includes(role)) throw new Error(`Role must be one of: ${USER_ROLES.join(', ')}`);

await connectDatabase();

let specialtyId;
if (role === 'DOCTOR') {
  if (!specialtyCode) throw new Error('A specialty code is required for a DOCTOR account (e.g. ORTHOPEDICS)');
  const specialty = await Specialty.findOne({ code: specialtyCode.toUpperCase() });
  if (!specialty) throw new Error(`Specialty "${specialtyCode}" not found - run seed/seed.js first or create it via the admin API`);
  specialtyId = specialty._id;
}

// Deliberately NOT findOneAndUpdate: the password-hashing hook only runs on
// .save() (document middleware), not on query-level update operations, so
// using findOneAndUpdate here would silently store the password as plaintext.
let user = await User.findOne({ email: email.toLowerCase() });
if (user) {
  user.name = name; user.role = role; user.active = true; user.password = password;
  if (specialtyId) user.specialty = specialtyId;
} else {
  user = new User({ name, email, password, role, specialty: specialtyId });
}
await user.save();
console.log(`User ready: ${user.email} (${user.role})`);
process.exit(0);
