import Visit from '../models/Visit.js';
import { ApiError } from './apiError.js';

export function assertOwnsVisit(visit, user) {
  if (!user || user.role !== 'DOCTOR') return;

  const visitDoctorId = visit.doctor?._id || visit.doctor;
  if (String(visitDoctorId) !== String(user._id)) {
    throw new ApiError(403, 'هذه الزيارة تخص طبيبًا آخر');
  }

  const visitSpecialtyId = visit.specialty?._id || visit.specialty;
  if (String(visitSpecialtyId) !== String(user.specialty)) {
    throw new ApiError(403, 'هذه الزيارة تخص تخصصًا آخر');
  }
}

export async function assertTreatingDoctor(patientId, user) {
  if (!user || user.role !== 'DOCTOR') return;
  const treated = await Visit.exists({ patient: patientId, doctor: user._id });
  if (!treated) {
    throw new ApiError(403, 'غير مصرح لك بالاطلاع على بيانات مريض لم تعالجه');
  }
}
