import Specialty from '../models/Specialty.js';
import Visit from '../models/Visit.js';
import { publicSpecialty } from '../utils/sanitize.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listSpecialties = asyncHandler(async (req, res) => {
  const filter = req.query.all === 'true' ? {} : { active: true };
  const specialties = await Specialty.find(filter).sort({ name: 1 });
  res.json({ success: true, data: specialties.map(publicSpecialty) });
});

export const createSpecialty = asyncHandler(async (req, res) => {
  const { name, code, description, queuePrefix, uiProfile } = req.body;
  if (!name || !code) throw new ApiError(400, 'Name and code are required');
  const specialty = await Specialty.create({ name, code, description, ...(queuePrefix !== undefined ? { queuePrefix } : {}), ...(uiProfile ? { uiProfile } : {}) });
  await audit(req, 'SPECIALTY_CREATED', 'Specialty', specialty._id, { name, code });
  res.status(201).json({ success: true, data: publicSpecialty(specialty) });
});

export const updateSpecialty = asyncHandler(async (req, res) => {
  const allowed = ['name', 'code', 'description', 'queuePrefix', 'uiProfile'];
  const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  const specialty = await Specialty.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true });
  if (!specialty) throw new ApiError(404, 'Specialty not found');
  await audit(req, 'SPECIALTY_UPDATED', 'Specialty', specialty._id, { fields: Object.keys(changes) });
  res.json({ success: true, data: publicSpecialty(specialty) });
});

// Specialties are never hard-deleted once they may be referenced by
// historical visits - only ever activated/deactivated (section 21).
export const setSpecialtyStatus = asyncHandler(async (req, res) => {
  const specialty = await Specialty.findByIdAndUpdate(req.params.id, { active: Boolean(req.body.active) }, { new: true });
  if (!specialty) throw new ApiError(404, 'Specialty not found');
  await audit(req, specialty.active ? 'SPECIALTY_ACTIVATED' : 'SPECIALTY_DEACTIVATED', 'Specialty', specialty._id);
  res.json({ success: true, data: publicSpecialty(specialty) });
});

export const getSpecialty = asyncHandler(async (req, res) => {
  const specialty = await Specialty.findById(req.params.id);
  if (!specialty) throw new ApiError(404, 'Specialty not found');
  const [totalVisits, totalPatients] = await Promise.all([
    Visit.countDocuments({ specialty: specialty._id }),
    Visit.distinct('patient', { specialty: specialty._id }).then((ids) => ids.length)
  ]);
  res.json({ success: true, data: { ...publicSpecialty(specialty), totalVisits, totalPatients } });
});
