import Patient from '../models/Patient.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { publicPatient } from '../utils/sanitize.js';

function cleanUniqueList(items = [], max, mapFn) {
  const seen = new Set();
  const result = [];
  for (const raw of items) {
    const mapped = mapFn(raw);
    if (!mapped.name) continue;
    const key = mapped.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(mapped);
    if (result.length >= max) break;
  }
  return result;
}

export async function updateClinicalProfile(patientId, payload, user, req = null) {
  const patient = await Patient.findById(patientId);
  if (!patient || !patient.active) {
    throw new ApiError(404, 'المريض غير موجود أو غير نشط');
  }

  const changedSections = [];
  const counts = {};

  if (payload.bloodType !== undefined) {
    patient.bloodType = payload.bloodType || undefined;
    changedSections.push('bloodType');
  }

  if (Array.isArray(payload.allergies)) {
    patient.allergies = cleanUniqueList(payload.allergies, 30, (item) => ({
      name: String(item.name || '').trim(),
      ...(item.reaction ? { reaction: String(item.reaction).trim() } : {}),
      ...(item.severity ? { severity: item.severity } : {})
    }));
    changedSections.push('allergies');
    counts.allergies = patient.allergies.length;
  }

  if (Array.isArray(payload.chronicConditions)) {
    patient.chronicConditions = cleanUniqueList(payload.chronicConditions, 30, (item) => ({
      name: String(item.name || '').trim(),
      ...(item.notes ? { notes: String(item.notes).trim() } : {})
    }));
    changedSections.push('chronicConditions');
    counts.chronicConditions = patient.chronicConditions.length;
  }

  if (Array.isArray(payload.currentMedications)) {
    patient.currentMedications = cleanUniqueList(payload.currentMedications, 40, (item) => ({
      name: String(item.name || '').trim(),
      ...(item.dose ? { dose: String(item.dose).trim() } : {}),
      ...(item.notes ? { notes: String(item.notes).trim() } : {})
    }));
    changedSections.push('currentMedications');
    counts.currentMedications = patient.currentMedications.length;
  }

  patient.clinicalProfileUpdatedAt = new Date();
  patient.clinicalProfileUpdatedBy = user._id;
  await patient.save();

  await audit(req || { user }, 'PATIENT_CLINICAL_PROFILE_UPDATED', 'Patient', patient._id, {
    sections: changedSections,
    counts
  });

  return publicPatient(patient, user.role, { includeClinical: true });
}
