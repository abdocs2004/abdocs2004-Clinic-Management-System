import {
  listCategories, createCategory, updateCategory, listMedicalServices,
  createMedicalService, updateMedicalService, importMedicalServices,
} from '../services/medicalCatalogService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// غير الإدارة (دكتور/استقبال/معمل/أشعة) يرى الخدمات والتصنيفات النشطة فقط.
const isAdmin = (req) => req.user.role === 'ADMIN';

export const getCategories = asyncHandler(async (req, res) => {
  const data = await listCategories({ department: req.query.department, activeOnly: !isAdmin(req) || req.query.active === 'true' });
  res.json({ success: true, data });
});
export const postCategory = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await createCategory(req.body, req.user) });
});
export const patchCategory = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await updateCategory(req.params.id, req.body, req.user) });
});

export const getServices = asyncHandler(async (req, res) => {
  const data = await listMedicalServices({
    department: req.query.department,
    categoryId: req.query.categoryId,
    q: req.query.q,
    active: req.query.active,
    activeOnly: !isAdmin(req),
  });
  res.json({ success: true, data });
});
export const postService = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await createMedicalService(req.body, req.user) });
});
export const patchService = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await updateMedicalService(req.params.id, req.body, req.user) });
});
export const postImport = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await importMedicalServices(req.body.department, req.body.rows, req.user) });
});
