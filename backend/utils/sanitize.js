function computeAge(dateOfBirth, fallbackAge) {
  if (!dateOfBirth) return fallbackAge;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return fallbackAge;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export function publicPatient(patient, role = null, { includeClinical = false } = {}) {
  const value = patient.toObject ? patient.toObject() : patient;
  const result = {
    id: value._id,
    _id: value._id,
    serialNumber: value.serialNumber,
    fullName: value.fullName,
    dateOfBirth: value.dateOfBirth,
    age: computeAge(value.dateOfBirth, value.age),
    gender: value.gender,
    phone: value.phone,
    phoneNormalized: value.phoneNormalized,
    address: value.address,
    medicalNotes: value.medicalNotes,
    active: value.active,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt
  };
  if (role !== 'PHARMACIST') {
    result.emergencyContact = value.emergencyContact;
  }
  if (role === 'RECEPTIONIST' || role === 'ADMIN') {
    result.messagingConsent = value.messagingConsent;
    result.discountPercent = value.discountPercent || 0;
    result.discountNote = value.discountNote || '';
    result.staffRelative = value.staffRelative?.employee
      ? { employee: value.staffRelative.employee, relationship: value.staffRelative.relationship || '' }
      : null;
  }
  if (includeClinical) {
    if (role === 'DOCTOR' || role === 'ADMIN') {
      result.bloodType = value.bloodType || null;
      result.allergies = value.allergies || [];
      result.chronicConditions = value.chronicConditions || [];
      result.currentMedications = value.currentMedications || [];
      result.clinicalProfileUpdatedAt = value.clinicalProfileUpdatedAt || null;
    } else if (role === 'PHARMACIST') {
      result.allergies = value.allergies || [];
      result.currentMedications = value.currentMedications || [];
    }
  }
  return result;
}

// Works whether `specialty` was populated (an object) or left as a raw
// ObjectId - never leaks `password`.
export function publicUser(user) {
  const value = user.toObject ? user.toObject() : user;
  return {
    id: value._id,
    name: value.name,
    email: value.email,
    role: value.role,
    specialty: value.specialty && value.specialty.name ? publicSpecialty(value.specialty) : (value.specialty || null),
    room: value.room && value.room.name ? { id: value.room._id, _id: value.room._id, name: value.room.name, code: value.room.code } : (value.room || null),
    active: value.active,
    referralDiscountPercent: value.referralDiscountPercent || 0,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt
  };
}

export function publicSpecialty(specialty) {
  const value = specialty.toObject ? specialty.toObject() : specialty;
  const effectivePrefix = value.queuePrefix || (value.name ? String(value.name).trim().charAt(0) : 'ع');
  return { id: value._id, name: value.name, code: value.code, description: value.description, queuePrefix: value.queuePrefix || '', effectivePrefix, uiProfile: value.uiProfile || 'GENERAL', active: value.active };
}
