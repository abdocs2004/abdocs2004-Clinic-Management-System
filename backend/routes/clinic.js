import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getClinicProfileData } from '../services/documentService.js';
import { getLogoFile, saveLogo, resetLogo } from '../services/clinicBrandService.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

// عامة (صفحة الدخول والشاشة): اسم المركز وبياناته فقط بدون أي بيانات حساسة
router.get('/clinic/public', asyncHandler(async (req, res) => {
  const c = await getClinicProfileData();
  res.json({ success: true, data: { name: c.name, address: c.address, phone: c.phone, currency: c.currency } });
}));

router.get('/clinic/logo', asyncHandler(async (req, res) => {
  const file = await getLogoFile();
  if (!file) return res.status(404).end();
  res.set('Content-Type', file.mime);
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.set('Cache-Control', 'no-cache'); // يُعاد التحقق دائمًا فيظهر الشعار الجديد فورًا
  res.send(file.buffer);
}));

router.post('/admin/clinic/logo', authenticate, can('clinic:write'), upload.single('logo'), asyncHandler(async (req, res) => {
  const data = await saveLogo(req.file, req.user);
  res.json({ success: true, data });
}));

router.delete('/admin/clinic/logo', authenticate, can('clinic:write'), asyncHandler(async (req, res) => {
  await resetLogo(req.user);
  res.json({ success: true });
}));

export default router;
